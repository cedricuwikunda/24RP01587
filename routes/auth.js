const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');

const router = express.Router();

// Get Options & Departments for dropdowns and filters
router.get('/catalog', async (req, res, next) => {
  try {
    const [options] = await pool.query(`
      SELECT o.OptionCode, o.OptionName, o.StudnetRegNumber,
             d.DepartmentCode, d.DepartmentName
      FROM \`Option\` o
      LEFT JOIN \`Department\` d ON d.OptionCode = o.OptionCode
      ORDER BY o.OptionName ASC
    `);
    const [departments] = await pool.query(`
      SELECT DepartmentCode, DepartmentName, OptionCode
      FROM \`Department\`
      ORDER BY DepartmentName ASC
    `);
    res.json({ options, departments });
  } catch (err) {
    next(err);
  }
});

const DASHBOARD_ROUTES = {
  Student: '/student/dashboard',
  Supervisor: '/supervisor/dashboard',
  Admin: '/admin/dashboard'
};

function getDashboardRoute(role) {
  return DASHBOARD_ROUTES[role] || '/';
}

function formatStudentUser(student) {
  return {
    role: 'Student',
    id: student.StudentRegNumber,
    regNumber: student.StudentRegNumber,
    firstName: student.StudentFirstName,
    lastName: student.StudentLastName,
    fullName: `${student.StudentFirstName} ${student.StudentLastName}`,
    email: student.StudentEmail,
    phone: student.StudentPhoneNumber,
    optionCode: student.OptionCode,
    optionName: student.OptionName || student.OptionCode
  };
}

function formatSupervisorUser(sup) {
  return {
    role: 'Supervisor',
    id: sup.SupervisorEmail,
    email: sup.SupervisorEmail,
    firstName: sup.SpervisorFirstName,
    lastName: sup.SupervisorLastName,
    fullName: `${sup.SpervisorFirstName} ${sup.SupervisorLastName}`,
    phone: sup.SpervisorPhoneNumber,
    specialization: sup.Specialization
  };
}

function formatAdminUser(admin) {
  return {
    role: 'Admin',
    id: admin.AdminUsername,
    adminId: admin.AdminId,
    fullName: admin.AdminFullName,
    email: admin.AdminEmail,
    departmentCode: admin.DepartmentCode,
    departmentName: admin.DepartmentName
  };
}

async function authenticateStudent(identifier, password) {
  const raw = String(identifier).trim();
  const regUpper = raw.toUpperCase();
  const emailLower = raw.toLowerCase();
  const [rows] = await pool.query(
    `SELECT s.*, o.OptionName
     FROM \`Student\` s
     LEFT JOIN \`Option\` o ON o.OptionCode = s.OptionCode
     WHERE s.StudentRegNumber = ? OR LOWER(s.StudentEmail) = ?`,
    [regUpper, emailLower]
  );

  for (const student of rows) {
    if (await bcrypt.compare(String(password), student.StudentPassword)) {
      return formatStudentUser(student);
    }
  }
  return null;
}

async function authenticateSupervisor(identifier, password) {
  const emailClean = String(identifier).trim().toLowerCase();
  const [rows] = await pool.query(
    'SELECT * FROM `Supervisor` WHERE LOWER(SupervisorEmail) = ?',
    [emailClean]
  );

  for (const sup of rows) {
    if (await bcrypt.compare(String(password), sup.SupervisorPassword)) {
      return formatSupervisorUser(sup);
    }
  }
  return null;
}

async function authenticateAdmin(identifier, password) {
  const cleanId = String(identifier).trim();
  const lowerId = cleanId.toLowerCase();
  const [rows] = await pool.query(
    `SELECT a.*, d.DepartmentName
     FROM \`ProgramAdmin\` a
     LEFT JOIN \`Department\` d ON d.DepartmentCode = a.DepartmentCode
     WHERE LOWER(a.AdminUsername) = ? OR LOWER(a.AdminEmail) = ?`,
    [lowerId, lowerId]
  );

  for (const admin of rows) {
    if (await bcrypt.compare(String(password), admin.AdminPassword)) {
      return formatAdminUser(admin);
    }
  }
  return null;
}

// Get current session user
router.get('/me', (req, res) => {
  if (!req.session || !req.session.user) {
    return res.json({ user: null, redirectTo: '/' });
  }
  res.json({
    user: req.session.user,
    redirectTo: getDashboardRoute(req.session.user.role)
  });
});

// Unified Login for all users (Student, Supervisor, Program Admin)
router.post('/login', async (req, res, next) => {
  try {
    const { Identifier, Password } = req.body;
    if (!Identifier || !String(Identifier).trim() || !Password) {
      return res.status(400).json({ error: 'Identifier and Password are required.' });
    }

    const authenticators = [authenticateStudent, authenticateSupervisor, authenticateAdmin];
    let user = null;
    for (const authenticate of authenticators) {
      user = await authenticate(Identifier, Password);
      if (user) break;
    }

    if (!user) {
      return res.status(401).json({ error: 'Invalid login credentials.' });
    }

    req.session.user = user;
    res.json({
      message: `Welcome, ${user.fullName}! Redirecting to your ${user.role} dashboard.`,
      user,
      redirectTo: getDashboardRoute(user.role)
    });
  } catch (err) {
    next(err);
  }
});

// Student Registration
router.post('/student/register', async (req, res, next) => {
  try {
    const {
      StudentRegNumber,
      StudentFirstName,
      StudentLastName,
      StudentGender,
      StudentEmail,
      StudentPhoneNumber,
      OptionCode,
      Password
    } = req.body;

    if (
      !StudentRegNumber ||
      !StudentFirstName ||
      !StudentLastName ||
      !StudentGender ||
      !StudentEmail ||
      !StudentPhoneNumber ||
      !OptionCode ||
      !Password
    ) {
      return res.status(400).json({ error: 'All student registration fields are required.' });
    }

    if (String(Password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const regUpper = String(StudentRegNumber).trim().toUpperCase();
    const emailClean = String(StudentEmail).trim().toLowerCase();
    const phoneClean = String(StudentPhoneNumber).trim();

    const [optionRows] = await pool.query(
      'SELECT OptionCode, OptionName, StudnetRegNumber FROM `Option` WHERE OptionCode = ?',
      [OptionCode]
    );
    if (optionRows.length === 0) {
      return res.status(400).json({ error: 'Selected Program Option does not exist.' });
    }

    const [existing] = await pool.query(
      `SELECT StudentRegNumber, StudentEmail, StudentPhoneNumber
       FROM \`Student\`
       WHERE StudentRegNumber = ? OR StudentEmail = ? OR StudentPhoneNumber = ?`,
      [regUpper, emailClean, phoneClean]
    );
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'A student with that Registration Number, Email, or Phone Number already exists.'
      });
    }

    const passwordHash = await bcrypt.hash(String(Password), 10);

    await pool.query(
      `INSERT INTO \`Student\`
        (StudentRegNumber, StudentFirstName, StudentLastName, StudentGender, StudentEmail, StudentPhoneNumber, StudentPassword, OptionCode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        regUpper,
        String(StudentFirstName).trim(),
        String(StudentLastName).trim(),
        StudentGender,
        emailClean,
        phoneClean,
        passwordHash,
        OptionCode
      ]
    );

    // Populate Option.StudnetRegNumber if currently unassigned
    if (!optionRows[0].StudnetRegNumber) {
      await pool.query(
        'UPDATE `Option` SET StudnetRegNumber = ? WHERE OptionCode = ? AND StudnetRegNumber IS NULL',
        [regUpper, OptionCode]
      );
    }

    const user = formatStudentUser({
      StudentRegNumber: regUpper,
      StudentFirstName: String(StudentFirstName).trim(),
      StudentLastName: String(StudentLastName).trim(),
      StudentEmail: emailClean,
      StudentPhoneNumber: phoneClean,
      OptionCode,
      OptionName: optionRows[0].OptionName
    });

    req.session.user = user;
    res.status(201).json({
      message: 'Student account created successfully.',
      user,
      redirectTo: getDashboardRoute(user.role)
    });
  } catch (err) {
    next(err);
  }
});

// Student Login (legacy alias)
router.post('/student/login', async (req, res, next) => {
  try {
    const { StudentRegNumber, Password } = req.body;
    if (!StudentRegNumber || !Password) {
      return res.status(400).json({ error: 'Registration Number and Password are required.' });
    }

    const user = await authenticateStudent(StudentRegNumber, Password);
    if (!user) {
      return res.status(401).json({ error: 'Invalid Registration Number or Password.' });
    }

    req.session.user = user;
    res.json({
      message: 'Login successful.',
      user,
      redirectTo: getDashboardRoute(user.role)
    });
  } catch (err) {
    next(err);
  }
});

// Supervisor Login (legacy alias)
router.post('/supervisor/login', async (req, res, next) => {
  try {
    const { SupervisorEmail, Password } = req.body;
    if (!SupervisorEmail || !Password) {
      return res.status(400).json({ error: 'Supervisor Email and Password are required.' });
    }

    const user = await authenticateSupervisor(SupervisorEmail, Password);
    if (!user) {
      return res.status(401).json({ error: 'Invalid Supervisor Email or Password.' });
    }

    req.session.user = user;
    res.json({
      message: 'Supervisor login successful.',
      user,
      redirectTo: getDashboardRoute(user.role)
    });
  } catch (err) {
    next(err);
  }
});

// Program Admin Login (legacy alias)
router.post('/admin/login', async (req, res, next) => {
  try {
    const { Identifier, Password } = req.body;
    if (!Identifier || !Password) {
      return res.status(400).json({ error: 'Admin username/email and Password are required.' });
    }

    const user = await authenticateAdmin(Identifier, Password);
    if (!user) {
      return res.status(401).json({ error: 'Invalid Program Admin credentials.' });
    }

    req.session.user = user;
    res.json({
      message: 'Program Admin login successful.',
      user,
      redirectTo: getDashboardRoute(user.role)
    });
  } catch (err) {
    next(err);
  }
});

// Logout
router.post('/logout', (req, res) => {
  if (!req.session) {
    return res.json({ message: 'Logged out.' });
  }
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ message: 'Logged out successfully.' });
  });
});

module.exports = router;
