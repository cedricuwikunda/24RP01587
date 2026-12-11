const express = require('express');
const { pool } = require('../config/db');
const { requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(requireRole('Supervisor'));

// Get projects assigned to the logged-in supervisor
router.get('/projects', async (req, res, next) => {
  try {
    const email = req.session.user.id;
    const [projects] = await pool.query(
      `SELECT
        p.*,
        o.OptionName,
        d.DepartmentName,
        s.StudentFirstName,
        s.StudentLastName,
        s.StudentEmail,
        s.StudentPhoneNumber,
        (SELECT COUNT(*) FROM \`ProjectInteraction\` pi WHERE pi.ProjectCode = p.ProjectCode) AS InteractionCount
       FROM \`Project\` p
       LEFT JOIN \`Option\` o ON o.OptionCode = p.OptionCode
       LEFT JOIN \`Department\` d ON d.OptionCode = p.OptionCode
       LEFT JOIN \`Student\` s ON s.StudentRegNumber = p.StudentRegNumber
       WHERE p.AssignedSupervisorEmail = ?
       ORDER BY p.UpdatedAt DESC`,
      [email]
    );
    res.json({ projects });
  } catch (err) {
    next(err);
  }
});

// Supervisor updates progress / marks completion / recommends for market
router.patch('/projects/:code/status', async (req, res, next) => {
  try {
    const projectCode = req.params.code;
    const { ProjectStatus, MarketStatus, Remark } = req.body;

    const [rows] = await pool.query(
      'SELECT * FROM `Project` WHERE ProjectCode = ? AND AssignedSupervisorEmail = ?',
      [projectCode, req.session.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Project not found or not assigned to you.' });
    }

    const project = rows[0];
    const allowedSupervisorStatuses = ['Approved', 'In Progress', 'Completed'];
    const nextStatus = ProjectStatus || project.ProjectStatus;
    if (!allowedSupervisorStatuses.includes(nextStatus)) {
      return res.status(400).json({ error: 'Supervisors can set status to Approved, In Progress, or Completed.' });
    }

    let nextMarket = project.MarketStatus;
    if (MarketStatus && ['Not Ready', 'Under Review'].includes(MarketStatus)) {
      nextMarket = MarketStatus;
    } else if (nextStatus === 'Completed' && project.MarketStatus === 'Not Ready') {
      nextMarket = 'Under Review';
    }

    await pool.query(
      `UPDATE \`Project\`
       SET ProjectStatus = ?,
           MarketStatus = ?
       WHERE ProjectCode = ?`,
      [nextStatus, nextMarket, projectCode]
    );

    const stage = nextStatus === 'Completed' ? 'Completion' : 'Progress';
    const message =
      (Remark && String(Remark).trim()) ||
      `Supervisor updated project status to "${nextStatus}" (Market status: ${nextMarket}).`;

    await pool.query(
      `INSERT INTO \`ProjectInteraction\`
        (ProjectCode, SenderRole, SenderIdentifier, SenderName, Stage, Message)
       VALUES (?, 'Supervisor', ?, ?, ?, ?)`,
      [projectCode, req.session.user.id, req.session.user.fullName, stage, message]
    );

    res.json({ message: 'Project progress updated successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
