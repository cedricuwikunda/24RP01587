const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { requireRole } = require('../middleware/auth');

const router = express.Router();

// All admin routes require Program Admin role
router.use(requireRole('Admin'));

// Dashboard overview stats
router.get('/overview', async (req, res, next) => {
  try {
    const [[projectStats]] = await pool.query(`
      SELECT
        COUNT(*) AS totalProjects,
        SUM(ProjectStatus = 'Pending') AS pendingCount,
        SUM(ProjectStatus = 'Approved') AS approvedCount,
        SUM(ProjectStatus = 'In Progress') AS inProgressCount,
        SUM(ProjectStatus = 'Completed') AS completedCount,
        SUM(ProjectStatus = 'Rejected') AS rejectedCount,
        SUM(MarketStatus IN ('Promoted', 'On Market')) AS marketPromotedCount
      FROM \`Project\`
    `);
    const [[studentCount]] = await pool.query('SELECT COUNT(*) AS totalStudents FROM `Student`');
    const [[supervisorCount]] = await pool.query('SELECT COUNT(*) AS totalSupervisors FROM `Supervisor`');

    res.json({
      stats: {
        ...projectStats,
        totalStudents: studentCount.totalStudents,
        totalSupervisors: supervisorCount.totalSupervisors
      }
    });
  } catch (err) {
    next(err);
  }
});

// List all supervisors
router.get('/supervisors', async (req, res, next) => {
  try {
    const [supervisors] = await pool.query(`
      SELECT
        s.SupervisorEmail,
        s.SpervisorFirstName,
        s.SupervisorLastName,
        s.SpervisorPhoneNumber,
        s.ProjectCode,
        s.Specialization,
        (SELECT COUNT(*) FROM \`Project\` p WHERE p.AssignedSupervisorEmail = s.SupervisorEmail) AS AssignedCount
      FROM \`Supervisor\` s
      ORDER BY s.SpervisorFirstName ASC, s.SupervisorLastName ASC
    `);
    res.json({ supervisors });
  } catch (err) {
    next(err);
  }
});

// Create a new supervisor
router.post('/supervisors', async (req, res, next) => {
  try {
    const {
      SupervisorEmail,
      SpervisorFirstName,
      SupervisorLastName,
      SpervisorPhoneNumber,
      Specialization,
      Password
    } = req.body;

    if (!SupervisorEmail || !SpervisorFirstName || !SupervisorLastName || !SpervisorPhoneNumber) {
      return res.status(400).json({ error: 'Email, first name, last name, and phone number are required.' });
    }

    const emailClean = String(SupervisorEmail).trim().toLowerCase();
    const [existing] = await pool.query(
      'SELECT SupervisorEmail FROM `Supervisor` WHERE SupervisorEmail = ?',
      [emailClean]
    );
    if (existing.length > 0) {
      return res.status(409).json({ error: 'A supervisor with that email already exists.' });
    }

    const hash = await bcrypt.hash(String(Password || 'Supervisor@123'), 10);
    await pool.query(
      `INSERT INTO \`Supervisor\`
        (SupervisorEmail, SpervisorFirstName, SupervisorLastName, SpervisorPhoneNumber, ProjectCode, SupervisorPassword, Specialization)
       VALUES (?, ?, ?, ?, NULL, ?, ?)`,
      [
        emailClean,
        String(SpervisorFirstName).trim(),
        String(SupervisorLastName).trim(),
        String(SpervisorPhoneNumber).trim(),
        hash,
        Specialization ? String(Specialization).trim() : null
      ]
    );

    res.status(201).json({ message: 'Supervisor added successfully.' });
  } catch (err) {
    next(err);
  }
});

// List registered students
router.get('/students', async (req, res, next) => {
  try {
    const [students] = await pool.query(`
      SELECT
        s.StudentRegNumber, s.StudentFirstName, s.StudentLastName,
        s.StudentGender, s.StudentEmail, s.StudentPhoneNumber,
        s.OptionCode, o.OptionName, s.CreatedAt
      FROM \`Student\` s
      LEFT JOIN \`Option\` o ON o.OptionCode = s.OptionCode
      ORDER BY s.CreatedAt DESC
    `);
    res.json({ students });
  } catch (err) {
    next(err);
  }
});

// Add Program Option
router.post('/options', async (req, res, next) => {
  try {
    const { OptionCode, OptionName } = req.body;
    if (!OptionCode || !OptionName) {
      return res.status(400).json({ error: 'OptionCode and OptionName are required.' });
    }
    const code = String(OptionCode).trim().toUpperCase();
    await pool.query(
      'INSERT INTO `Option` (OptionCode, OptionName, StudnetRegNumber) VALUES (?, ?, NULL)',
      [code, String(OptionName).trim()]
    );
    res.status(201).json({ message: 'Program Option added successfully.' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'OptionCode already exists.' });
    }
    next(err);
  }
});

// Add Department
router.post('/departments', async (req, res, next) => {
  try {
    const { DepartmentCode, DepartmentName, OptionCode } = req.body;
    if (!DepartmentCode || !DepartmentName) {
      return res.status(400).json({ error: 'DepartmentCode and DepartmentName are required.' });
    }
    const code = String(DepartmentCode).trim().toUpperCase();
    await pool.query(
      'INSERT INTO `Department` (DepartmentCode, DepartmentName, OptionCode) VALUES (?, ?, ?)',
      [code, String(DepartmentName).trim(), OptionCode || null]
    );
    res.status(201).json({ message: 'Department added successfully.' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'DepartmentCode already exists.' });
    }
    next(err);
  }
});

// Program reviews proposal: Approve/Reject & Assign Supervisor
router.patch('/projects/:code/review', async (req, res, next) => {
  try {
    const projectCode = req.params.code;
    const { ProjectStatus, AssignedSupervisorEmail, ApprovalRemarks } = req.body;

    const [projRows] = await pool.query('SELECT * FROM `Project` WHERE ProjectCode = ?', [projectCode]);
    if (projRows.length === 0) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    const allowedStatuses = ['Pending', 'Approved', 'Rejected', 'In Progress', 'Completed'];
    const nextStatus = ProjectStatus || projRows[0].ProjectStatus;
    if (!allowedStatuses.includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid ProjectStatus.' });
    }

    let supervisorEmail = AssignedSupervisorEmail !== undefined
      ? (AssignedSupervisorEmail || null)
      : projRows[0].AssignedSupervisorEmail;

    if (['Approved', 'In Progress'].includes(nextStatus) && !supervisorEmail) {
      return res.status(400).json({
        error: 'Please assign a Supervisor when approving a project.'
      });
    }

    if (supervisorEmail) {
      const [supRows] = await pool.query(
        'SELECT SupervisorEmail, SpervisorFirstName, SupervisorLastName FROM `Supervisor` WHERE SupervisorEmail = ?',
        [supervisorEmail]
      );
      if (supRows.length === 0) {
        return res.status(400).json({ error: 'Selected Supervisor does not exist.' });
      }
      // Keep Supervisor.ProjectCode synchronized per schema
      await pool.query('UPDATE `Supervisor` SET ProjectCode = ? WHERE SupervisorEmail = ?', [
        projectCode,
        supervisorEmail
      ]);
    }

    await pool.query(
      `UPDATE \`Project\`
       SET ProjectStatus = ?,
           AssignedSupervisorEmail = ?,
           ApprovalRemarks = ?
       WHERE ProjectCode = ?`,
      [
        nextStatus,
        supervisorEmail,
        ApprovalRemarks !== undefined ? ApprovalRemarks : projRows[0].ApprovalRemarks,
        projectCode
      ]
    );

    const actionMessage = [
      `Program Admin updated status to "${nextStatus}".`,
      supervisorEmail ? `Assigned Supervisor: ${supervisorEmail}.` : null,
      ApprovalRemarks ? `Remarks: ${ApprovalRemarks}` : null
    ]
      .filter(Boolean)
      .join(' ');

    await pool.query(
      `INSERT INTO \`ProjectInteraction\`
        (ProjectCode, SenderRole, SenderIdentifier, SenderName, Stage, Message)
       VALUES (?, 'Admin', ?, ?, 'Proposal', ?)`,
      [projectCode, req.session.user.id, req.session.user.fullName, actionMessage]
    );

    res.json({ message: 'Project review and supervisor assignment saved.' });
  } catch (err) {
    next(err);
  }
});

// Promote / Market follow-up for innovated projects
router.patch('/projects/:code/market', async (req, res, next) => {
  try {
    const projectCode = req.params.code;
    const { MarketStatus, MarketNotes } = req.body;

    const allowedMarket = ['Not Ready', 'Under Review', 'Promoted', 'On Market'];
    if (!allowedMarket.includes(MarketStatus)) {
      return res.status(400).json({ error: 'Invalid MarketStatus value.' });
    }

    const [projRows] = await pool.query('SELECT ProjectCode FROM `Project` WHERE ProjectCode = ?', [
      projectCode
    ]);
    if (projRows.length === 0) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    await pool.query(
      'UPDATE `Project` SET MarketStatus = ?, MarketNotes = ? WHERE ProjectCode = ?',
      [MarketStatus, MarketNotes || null, projectCode]
    );

    await pool.query(
      `INSERT INTO \`ProjectInteraction\`
        (ProjectCode, SenderRole, SenderIdentifier, SenderName, Stage, Message)
       VALUES (?, 'Admin', ?, ?, 'Market', ?)`,
      [
        projectCode,
        req.session.user.id,
        req.session.user.fullName,
        `Market follow-up updated to "${MarketStatus}". ${MarketNotes || ''}`.trim()
      ]
    );

    res.json({ message: 'Market follow-up updated successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
