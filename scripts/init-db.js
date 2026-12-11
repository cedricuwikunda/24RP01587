const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
require('dotenv').config();

async function initDatabase() {
  const host = process.env.DB_HOST || '127.0.0.1';
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '';
  const dbName = process.env.DB_NAME || 'FYP';

  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true
  });

  try {
    console.log(`Connected to MySQL at ${host}:${port}. Initializing database '${dbName}'...`);

    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
    );
    await conn.query(`USE \`${dbName}\`;`);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`Student\` (
        \`StudentRegNumber\` VARCHAR(30) NOT NULL,
        \`StudentFirstName\` VARCHAR(100) NOT NULL,
        \`StudentLastName\` VARCHAR(100) NOT NULL,
        \`StudentGender\` ENUM('Male', 'Female', 'Other') NOT NULL,
        \`StudentEmail\` VARCHAR(150) NOT NULL,
        \`StudentPhoneNumber\` VARCHAR(30) NOT NULL,
        \`StudentPassword\` VARCHAR(255) NOT NULL,
        \`OptionCode\` VARCHAR(30) NULL,
        \`CreatedAt\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`StudentRegNumber\`),
        UNIQUE KEY \`uq_student_email\` (\`StudentEmail\`),
        UNIQUE KEY \`uq_student_phone\` (\`StudentPhoneNumber\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`Option\` (
        \`OptionCode\` VARCHAR(30) NOT NULL,
        \`OptionName\` VARCHAR(150) NOT NULL,
        \`StudnetRegNumber\` VARCHAR(30) NULL,
        PRIMARY KEY (\`OptionCode\`),
        KEY \`fk_option_student\` (\`StudnetRegNumber\`),
        CONSTRAINT \`fk_option_student\`
          FOREIGN KEY (\`StudnetRegNumber\`) REFERENCES \`Student\` (\`StudentRegNumber\`)
          ON DELETE SET NULL
          ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`Department\` (
        \`DepartmentCode\` VARCHAR(30) NOT NULL,
        \`DepartmentName\` VARCHAR(150) NOT NULL,
        \`OptionCode\` VARCHAR(30) NULL,
        PRIMARY KEY (\`DepartmentCode\`),
        KEY \`fk_department_option\` (\`OptionCode\`),
        CONSTRAINT \`fk_department_option\`
          FOREIGN KEY (\`OptionCode\`) REFERENCES \`Option\` (\`OptionCode\`)
          ON DELETE SET NULL
          ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`Project\` (
        \`ProjectCode\` VARCHAR(40) NOT NULL,
        \`ProjectName\` VARCHAR(200) NOT NULL,
        \`ProjectProblems\` TEXT NOT NULL,
        \`ProjectSolutions\` TEXT NOT NULL,
        \`ProjectAbstract\` TEXT NOT NULL,
        \`ProjectDissertation\` VARCHAR(255) NULL,
        \`ProjectSourceCodes\` VARCHAR(255) NULL,
        \`OptionCode\` VARCHAR(30) NOT NULL,
        \`StudentRegNumber\` VARCHAR(30) NULL,
        \`AssignedSupervisorEmail\` VARCHAR(150) NULL,
        \`ProjectStatus\` ENUM('Pending', 'Approved', 'Rejected', 'In Progress', 'Completed') NOT NULL DEFAULT 'Pending',
        \`MarketStatus\` ENUM('Not Ready', 'Under Review', 'Promoted', 'On Market') NOT NULL DEFAULT 'Not Ready',
        \`MarketNotes\` TEXT NULL,
        \`ApprovalRemarks\` TEXT NULL,
        \`CreatedAt\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`UpdatedAt\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`ProjectCode\`),
        KEY \`fk_project_option\` (\`OptionCode\`),
        KEY \`fk_project_student\` (\`StudentRegNumber\`),
        KEY \`idx_project_supervisor\` (\`AssignedSupervisorEmail\`),
        CONSTRAINT \`fk_project_option\`
          FOREIGN KEY (\`OptionCode\`) REFERENCES \`Option\` (\`OptionCode\`)
          ON DELETE RESTRICT
          ON UPDATE CASCADE,
        CONSTRAINT \`fk_project_student\`
          FOREIGN KEY (\`StudentRegNumber\`) REFERENCES \`Student\` (\`StudentRegNumber\`)
          ON DELETE CASCADE
          ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`Supervisor\` (
        \`SupervisorEmail\` VARCHAR(150) NOT NULL,
        \`SpervisorFirstName\` VARCHAR(100) NOT NULL,
        \`SupervisorLastName\` VARCHAR(100) NOT NULL,
        \`SpervisorPhoneNumber\` VARCHAR(30) NOT NULL,
        \`ProjectCode\` VARCHAR(40) NULL,
        \`SupervisorPassword\` VARCHAR(255) NOT NULL,
        \`Specialization\` VARCHAR(150) NULL,
        PRIMARY KEY (\`SupervisorEmail\`),
        KEY \`fk_supervisor_project\` (\`ProjectCode\`),
        CONSTRAINT \`fk_supervisor_project\`
          FOREIGN KEY (\`ProjectCode\`) REFERENCES \`Project\` (\`ProjectCode\`)
          ON DELETE SET NULL
          ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const [fkRows] = await conn.query(
      `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'Project' AND CONSTRAINT_NAME = 'fk_project_assigned_supervisor'`,
      [dbName]
    );
    if (fkRows.length === 0) {
      await conn.query(`
        ALTER TABLE \`Project\`
          ADD CONSTRAINT \`fk_project_assigned_supervisor\`
            FOREIGN KEY (\`AssignedSupervisorEmail\`) REFERENCES \`Supervisor\` (\`SupervisorEmail\`)
            ON DELETE SET NULL
            ON UPDATE CASCADE;
      `);
    }

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`ProgramAdmin\` (
        \`AdminId\` INT NOT NULL AUTO_INCREMENT,
        \`AdminUsername\` VARCHAR(60) NOT NULL,
        \`AdminFullName\` VARCHAR(150) NOT NULL,
        \`AdminEmail\` VARCHAR(150) NOT NULL,
        \`DepartmentCode\` VARCHAR(30) NULL,
        \`AdminPassword\` VARCHAR(255) NOT NULL,
        PRIMARY KEY (\`AdminId\`),
        UNIQUE KEY \`uq_admin_username\` (\`AdminUsername\`),
        UNIQUE KEY \`uq_admin_email\` (\`AdminEmail\`),
        KEY \`fk_admin_department\` (\`DepartmentCode\`),
        CONSTRAINT \`fk_admin_department\`
          FOREIGN KEY (\`DepartmentCode\`) REFERENCES \`Department\` (\`DepartmentCode\`)
          ON DELETE SET NULL
          ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`ProjectInteraction\` (
        \`InteractionId\` INT NOT NULL AUTO_INCREMENT,
        \`ProjectCode\` VARCHAR(40) NOT NULL,
        \`SenderRole\` ENUM('Student', 'Supervisor', 'Admin') NOT NULL,
        \`SenderIdentifier\` VARCHAR(150) NOT NULL,
        \`SenderName\` VARCHAR(150) NOT NULL,
        \`Stage\` ENUM('Proposal', 'Progress', 'Completion', 'Market') NOT NULL DEFAULT 'Progress',
        \`Message\` TEXT NOT NULL,
        \`AttachmentUrl\` VARCHAR(255) NULL,
        \`CreatedAt\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`InteractionId\`),
        KEY \`fk_interaction_project\` (\`ProjectCode\`),
        CONSTRAINT \`fk_interaction_project\`
          FOREIGN KEY (\`ProjectCode\`) REFERENCES \`Project\` (\`ProjectCode\`)
          ON DELETE CASCADE
          ON UPDATE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const studentHash = await bcrypt.hash('Student@123', 10);
    const supervisorHash = await bcrypt.hash('Supervisor@123', 10);
    const adminHash = await bcrypt.hash('Admin@123', 10);

    // Seed Students
    await conn.query(
      `INSERT IGNORE INTO \`Student\`
        (\`StudentRegNumber\`, \`StudentFirstName\`, \`StudentLastName\`, \`StudentGender\`, \`StudentEmail\`, \`StudentPhoneNumber\`, \`StudentPassword\`, \`OptionCode\`)
       VALUES
        ('24RP01587', 'Musanze', 'Scholar', 'Male', '24rp01587@rpmusanze.ac.rw', '+250788015870', ?, 'IT'),
        ('23RP04112', 'Alice', 'Uwimana', 'Female', 'a.uwimana@rpmusanze.ac.rw', '+250788411200', ?, 'SE'),
        ('23RP03890', 'Eric', 'Mugisha', 'Male', 'e.mugisha@rpmusanze.ac.rw', '+250788389000', ?, 'EE'),
        ('23RP02745', 'Divine', 'Iradukunda', 'Female', 'd.iradukunda@rpmusanze.ac.rw', '+250788274500', ?, 'HM')`,
      [studentHash, studentHash, studentHash, studentHash]
    );

    // Seed Options
    await conn.query(`
      INSERT IGNORE INTO \`Option\` (\`OptionCode\`, \`OptionName\`, \`StudnetRegNumber\`)
      VALUES
        ('IT', 'Information Technology', '24RP01587'),
        ('SE', 'Software Engineering', '23RP04112'),
        ('CS', 'Computer Science', NULL),
        ('EE', 'Electrical & Electronics Engineering', '23RP03890'),
        ('CE', 'Civil Engineering', NULL),
        ('HM', 'Hospitality & Eco-Tourism Management', '23RP02745')
    `);

    // Seed Departments
    await conn.query(`
      INSERT IGNORE INTO \`Department\` (\`DepartmentCode\`, \`DepartmentName\`, \`OptionCode\`)
      VALUES
        ('ICT', 'Department of Information and Communication Technology', 'IT'),
        ('SWE', 'Department of Software & Data Systems', 'SE'),
        ('EEE', 'Department of Electrical & Electronics Engineering', 'EE'),
        ('CIV', 'Department of Civil Engineering', 'CE'),
        ('THM', 'Department of Tourism & Hospitality Management', 'HM')
    `);

    // Seed Supervisors (without ProjectCode first, then link)
    await conn.query(
      `INSERT IGNORE INTO \`Supervisor\`
        (\`SupervisorEmail\`, \`SpervisorFirstName\`, \`SupervisorLastName\`, \`SpervisorPhoneNumber\`, \`ProjectCode\`, \`SupervisorPassword\`, \`Specialization\`)
       VALUES
        ('j.habimana@rpmusanze.ac.rw', 'Jean', 'Habimana', '+250788101010', NULL, ?, 'Software Engineering & Applied AI'),
        ('m.mukamana@rpmusanze.ac.rw', 'Marie', 'Mukamana', '+250788202020', NULL, ?, 'IoT, Embedded Systems & Smart Agriculture'),
        ('p.nsengiyumva@rpmusanze.ac.rw', 'Patrick', 'Nsengiyumva', '+250788303030', NULL, ?, 'MIS, Cloud Platforms & E-Tourism')`,
      [supervisorHash, supervisorHash, supervisorHash]
    );

    // Seed Program Admin
    await conn.query(
      `INSERT IGNORE INTO \`ProgramAdmin\`
        (\`AdminUsername\`, \`AdminFullName\`, \`AdminEmail\`, \`DepartmentCode\`, \`AdminPassword\`)
       VALUES
        ('admin', 'RP Musanze Program & MIS Coordinator', 'mis@rpmusanze.ac.rw', 'ICT', ?)`,
      [adminHash]
    );

    // Seed Projects (Completed & Archive + 1 Pending proposal for 24RP01587)
    await conn.query(`
      INSERT IGNORE INTO \`Project\`
        (\`ProjectCode\`, \`ProjectName\`, \`ProjectProblems\`, \`ProjectSolutions\`, \`ProjectAbstract\`, \`ProjectDissertation\`, \`ProjectSourceCodes\`, \`OptionCode\`, \`StudentRegNumber\`, \`AssignedSupervisorEmail\`, \`ProjectStatus\`, \`MarketStatus\`, \`MarketNotes\`, \`ApprovalRemarks\`)
      VALUES
        (
          'FYP-2025-IT-001',
          'Smart Irish Potato Late Blight Detection App',
          'Farmers in Musanze District lose up to 40% of potato harvests annually due to delayed identification of late blight disease in the field.',
          'An offline-capable mobile vision and web diagnostic system that classifies potato leaf diseases from smartphone photos and recommends targeted treatment.',
          'This project develops a convolutional neural network integrated with a lightweight web portal to assist Musanze smallholder potato farmers in early blight detection, yield preservation, and extension officer reporting.',
          '/uploads/dissertations/FYP-2025-IT-001.pdf',
          '/uploads/sourcecodes/FYP-2025-IT-001.zip',
          'SE',
          '23RP04112',
          'j.habimana@rpmusanze.ac.rw',
          'Completed',
          'On Market',
          'Piloted with 3 agricultural cooperatives in Kinigi Sector and supported by Musanze Agri-Hub.',
          'Approved and successfully defended. Recommended for agricultural market incubation.'
        ),
        (
          'FYP-2025-EE-002',
          'Solar-Powered Automated Greenhouse Irrigation Controller',
          'Manual irrigation in highland horticulture greenhouses wastes water and causes inconsistent crop moisture during dry seasons.',
          'An ESP32 soil-moisture and temperature telemetry controller powered by solar energy that automates drip valves and alerts farmers via SMS.',
          'Designed and implemented an IoT-driven solar irrigation unit tailored for Musanze vegetable growers, reducing water consumption by 38% while stabilizing greenhouse humidity.',
          '/uploads/dissertations/FYP-2025-EE-002.pdf',
          '/uploads/sourcecodes/FYP-2025-EE-002.zip',
          'EE',
          '23RP03890',
          'm.mukamana@rpmusanze.ac.rw',
          'Completed',
          'Promoted',
          'Shortlisted for RP Innovation Expo 2026.',
          'Excellent hardware prototype and complete source firmware.'
        ),
        (
          'FYP-2025-HM-003',
          'Volcanoes Eco-Lodge Booking & Community Guide Portal',
          'Local guesthouses and community tour guides around Volcanoes National Park lack a unified digital booking and itinerary platform.',
          'A multi-vendor web booking platform connecting community guides, eco-lodges, and cultural experiences with transparent mobile-money invoicing.',
          'The portal digitizes tourism service discovery in Musanze District, enabling local SMEs to manage room availability, certified guides, and visitor feedback.',
          '/uploads/dissertations/FYP-2025-HM-003.pdf',
          '/uploads/sourcecodes/FYP-2025-HM-003.zip',
          'HM',
          '23RP02745',
          'p.nsengiyumva@rpmusanze.ac.rw',
          'Completed',
          'Under Review',
          'Under review by Musanze District Tourism Office for commercial rollout.',
          'Completed with strong community impact.'
        ),
        (
          'FYP-2026-IT-101',
          'Digital Cooperative Milk Collection & Quality Ledger',
          'Dairy cooperatives in Northern Province rely on paper ledgers that cause delayed farmer payouts and inaccurate lactometer tracking.',
          'A web and USSD-ready milk collection management platform recording daily deliveries, fat/density checks, and automated monthly farmer statements.',
          'Proposed information system for dairy collection centers in Musanze to ensure transparent milk grading, cold-chain monitoring, and rapid mobile payouts.',
          NULL,
          NULL,
          'IT',
          '24RP01587',
          NULL,
          'Pending',
          'Not Ready',
          NULL,
          'Awaiting Program review and supervisor assignment.'
        )
    `);

    // Sync Supervisor.ProjectCode for exact schema compliance
    await conn.query(`UPDATE \`Supervisor\` SET \`ProjectCode\` = 'FYP-2025-IT-001' WHERE \`SupervisorEmail\` = 'j.habimana@rpmusanze.ac.rw'`);
    await conn.query(`UPDATE \`Supervisor\` SET \`ProjectCode\` = 'FYP-2025-EE-002' WHERE \`SupervisorEmail\` = 'm.mukamana@rpmusanze.ac.rw'`);
    await conn.query(`UPDATE \`Supervisor\` SET \`ProjectCode\` = 'FYP-2025-HM-003' WHERE \`SupervisorEmail\` = 'p.nsengiyumva@rpmusanze.ac.rw'`);

    // Seed sample interactions if empty
    const [intCount] = await conn.query('SELECT COUNT(*) AS cnt FROM `ProjectInteraction`');
    if (intCount[0].cnt === 0) {
      await conn.query(`
        INSERT INTO \`ProjectInteraction\`
          (\`ProjectCode\`, \`SenderRole\`, \`SenderIdentifier\`, \`SenderName\`, \`Stage\`, \`Message\`)
        VALUES
          ('FYP-2025-IT-001', 'Supervisor', 'j.habimana@rpmusanze.ac.rw', 'Dr. Jean Habimana', 'Completion', 'Final dissertation book and GitHub repository verified. Ready for market promotion review.'),
          ('FYP-2025-IT-001', 'Student', '23RP04112', 'Alice Uwimana', 'Market', 'Thank you Supervisor! We have attached the Kinigi cooperative pilot feedback in the dissertation appendix.'),
          ('FYP-2026-IT-101', 'Student', '24RP01587', 'Musanze Scholar', 'Proposal', 'Submitted initial proposal for the Cooperative Milk Collection Ledger. Looking forward to Program review.')
      `);
    }

    console.log('FYP database schema and seed data initialized successfully.');
  } finally {
    await conn.end();
  }
}

initDatabase().catch((err) => {
  console.error('Database initialization failed:', err.message);
  process.exit(1);
});
