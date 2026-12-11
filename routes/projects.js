const express = require('express');
const { pool } = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { findSimilarProjects } = require('../utils/similarity');

const router = express.Router();

const uploadProjectFiles = upload.fields([
  { name: 'dissertation', maxCount: 1 },
  { name: 'sourceCodes', maxCount: 1 }
]);

function resolveFilePath(req, fieldName, textFallback) {
  if (req.files && req.files[fieldName] && req.files[fieldName][0]) {
    const file = req.files[fieldName][0];
    const folder = fieldName === 'dissertation' ? 'dissertations' : 'sourcecodes';
    return `/uploads/${folder}/${file.filename}`;
  }
  if (textFallback !== undefined) {
    const trimmed = String(textFallback || '').trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
}

async function generateProjectCode(optionCode) {
  const year = new Date().getFullYear();
  const prefix = `FYP-${year}-${String(optionCode || 'GEN').toUpperCase()}-`;
  const [rows] = await pool.query(
    'SELECT ProjectCode FROM `Project` WHERE ProjectCode LIKE ? ORDER BY ProjectCode DESC LIMIT 1',
    [`${prefix}%`]
  );
  let nextNum = 101;
  if (rows.length > 0) {
    const parts = rows[0].ProjectCode.split('-');
    const last = parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(last)) nextNum = last + 1;
  }
  return `${prefix}${String(nextNum).padStart(3, '0')}`;
}

// Search & list projects (supports searching done projects, filtering by option/status/market/mine)
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { q, optionCode, status, marketStatus, mine, doneOnly } = req.query;

    const conditions = [];
    const params = [];

    if (q && String(q).trim()) {
      const like = `%${String(q).trim()}%`;
      conditions.push(`(
        p.ProjectCode LIKE ? OR
        p.ProjectName LIKE ? OR
        p.ProjectProblems LIKE ? OR
        p.ProjectSolutions LIKE ? OR
        p.ProjectAbstract LIKE ? OR
        s.StudentRegNumber LIKE ? OR
        CONCAT(s.StudentFirstName, ' ', s.StudentLastName) LIKE ? OR
        o.OptionName LIKE ?
      )`);
      params.push(like, like, like, like, like, like, like, like);
    }

    if (optionCode) {
      conditions.push('p.OptionCode = ?');
      params.push(optionCode);
    }

    if (status) {
      conditions.push('p.ProjectStatus = ?');
      params.push(status);
    } else if (doneOnly === 'true') {
      conditions.push("p.ProjectStatus IN ('Approved', 'In Progress', 'Completed')");
    }

    if (marketStatus) {
      conditions.push('p.MarketStatus = ?');
      params.push(marketStatus);
    }

    if (mine === 'true' && req.session.user.role === 'Student') {
      conditions.push('p.StudentRegNumber = ?');
      params.push(req.session.user.id);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [rows] = await pool.query(
      `SELECT
        p.*,
        o.OptionName,
        d.DepartmentCode,
        d.DepartmentName,
        s.StudentFirstName,
        s.StudentLastName,
        s.StudentEmail,
        s.StudentPhoneNumber,
        sup.SpervisorFirstName,
        sup.SupervisorLastName,
        sup.SpervisorPhoneNumber,
        sup.Specialization,
        (SELECT COUNT(*) FROM \`ProjectInteraction\` pi WHERE pi.ProjectCode = p.ProjectCode) AS InteractionCount
       FROM \`Project\` p
       LEFT JOIN \`Option\` o ON o.OptionCode = p.OptionCode
       LEFT JOIN \`Department\` d ON d.OptionCode = p.OptionCode
       LEFT JOIN \`Student\` s ON s.StudentRegNumber = p.StudentRegNumber
       LEFT JOIN \`Supervisor\` sup ON sup.SupervisorEmail = p.AssignedSupervisorEmail
       ${whereClause}
       ORDER BY p.UpdatedAt DESC, p.CreatedAt DESC`,
      params
    );

    res.json({ projects: rows });
  } catch (err) {
    next(err);
  }
});

// Anti-cloning / similarity verification endpoint
router.post('/check-similarity', requireAuth, async (req, res, next) => {
  try {
    const { ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract, excludeCode } = req.body;
    const [existing] = await pool.query(
      'SELECT ProjectCode, ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract, ProjectStatus, OptionCode, StudentRegNumber FROM `Project`'
    );
    const matches = findSimilarProjects(
      { ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract, excludeCode },
      existing
    );

    const maxScore = matches.length > 0 ? matches[0].similarityPercent : 0;
    res.json({
      matches,
      maxScore,
      riskLevel: maxScore >= 45 ? 'high' : maxScore >= 25 ? 'moderate' : 'low'
    });
  } catch (err) {
    next(err);
  }
});

// Get single project details
router.get('/:code', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT
        p.*,
        o.OptionName,
        d.DepartmentCode,
        d.DepartmentName,
        s.StudentFirstName,
        s.StudentLastName,
        s.StudentEmail,
        s.StudentPhoneNumber,
        sup.SpervisorFirstName,
        sup.SupervisorLastName,
        sup.SpervisorPhoneNumber,
        sup.Specialization
       FROM \`Project\` p
       LEFT JOIN \`Option\` o ON o.OptionCode = p.OptionCode
       LEFT JOIN \`Department\` d ON d.OptionCode = p.OptionCode
       LEFT JOIN \`Student\` s ON s.StudentRegNumber = p.StudentRegNumber
       LEFT JOIN \`Supervisor\` sup ON sup.SupervisorEmail = p.AssignedSupervisorEmail
       WHERE p.ProjectCode = ?`,
      [req.params.code]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Project not found.' });
    }

    res.json({ project: rows[0] });
  } catch (err) {
    next(err);
  }
});

// Student submits a new project proposal to their Program
router.post('/', requireRole('Student'), uploadProjectFiles, async (req, res, next) => {
  try {
    const {
      ProjectCode,
      ProjectName,
      ProjectProblems,
      ProjectSolutions,
      ProjectAbstract,
      OptionCode,
      ProjectDissertationUrl,
      ProjectSourceCodesUrl
    } = req.body;

    if (!ProjectName || !ProjectProblems || !ProjectSolutions || !ProjectAbstract) {
      return res.status(400).json({
        error: 'Project Name, Problems, Solutions, and Abstract are required.'
      });
    }

    const chosenOption = OptionCode || req.session.user.optionCode;
    if (!chosenOption) {
      return res.status(400).json({ error: 'Program Option is required.' });
    }

    const [optRows] = await pool.query('SELECT OptionCode FROM `Option` WHERE OptionCode = ?', [
      chosenOption
    ]);
    if (optRows.length === 0) {
      return res.status(400).json({ error: 'Invalid Program Option.' });
    }

    const code = ProjectCode && String(ProjectCode).trim()
      ? String(ProjectCode).trim().toUpperCase()
      : await generateProjectCode(chosenOption);

    const [dupCode] = await pool.query('SELECT ProjectCode FROM `Project` WHERE ProjectCode = ?', [code]);
    if (dupCode.length > 0) {
      return res.status(409).json({ error: `Project Code '${code}' already exists.` });
    }

    // Run anti-cloning check to include advisory report
    const [existing] = await pool.query(
      'SELECT ProjectCode, ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract, ProjectStatus, OptionCode, StudentRegNumber FROM `Project`'
    );
    const similarMatches = findSimilarProjects(
      { ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract },
      existing
    );

    const dissertation = resolveFilePath(req, 'dissertation', ProjectDissertationUrl);
    const sourceCodes = resolveFilePath(req, 'sourceCodes', ProjectSourceCodesUrl);

    await pool.query(
      `INSERT INTO \`Project\`
        (ProjectCode, ProjectName, ProjectProblems, ProjectSolutions, ProjectAbstract,
         ProjectDissertation, ProjectSourceCodes, OptionCode, StudentRegNumber, ProjectStatus)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`,
      [
        code,
        String(ProjectName).trim(),
        String(ProjectProblems).trim(),
        String(ProjectSolutions).trim(),
        String(ProjectAbstract).trim(),
        dissertation || null,
        sourceCodes || null,
        chosenOption,
        req.session.user.id
      ]
    );

    await pool.query(
      `INSERT INTO \`ProjectInteraction\`
        (ProjectCode, SenderRole, SenderIdentifier, SenderName, Stage, Message)
       VALUES (?, 'Student', ?, ?, 'Proposal', ?)`,
      [
        code,
        req.session.user.id,
        req.session.user.fullName,
        `Submitted project proposal "${String(ProjectName).trim()}" to ${chosenOption} Program.`
      ]
    );

    res.status(201).json({
      message: 'Project proposal submitted to your Program for review.',
      ProjectCode: code,
      similarMatches
    });
  } catch (err) {
    next(err);
  }
});

// Student modifies a project ONLY BEFORE approval (Pending or Rejected)
router.put('/:code', requireRole('Student'), uploadProjectFiles, async (req, res, next) => {
  try {
    const projectCode = req.params.code;
    const [rows] = await pool.query(
      'SELECT * FROM `Project` WHERE ProjectCode = ? AND StudentRegNumber = ?',
      [projectCode, req.session.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Project not found under your account.' });
    }

    const project = rows[0];
    if (!['Pending', 'Rejected'].includes(project.ProjectStatus)) {
      return res.status(403).json({
        error: `Cannot modify proposal details after approval (current status: ${project.ProjectStatus}). Use deliverables upload for dissertation/source code.`
      });
    }

    const {
      ProjectName,
      ProjectProblems,
      ProjectSolutions,
      ProjectAbstract,
      OptionCode,
      ProjectDissertationUrl,
      ProjectSourceCodesUrl
    } = req.body;

    const dissertation = resolveFilePath(req, 'dissertation', ProjectDissertationUrl);
    const sourceCodes = resolveFilePath(req, 'sourceCodes', ProjectSourceCodesUrl);

    const nextStatus = project.ProjectStatus === 'Rejected' ? 'Pending' : project.ProjectStatus;

    await pool.query(
      `UPDATE \`Project\`
       SET ProjectName = ?,
           ProjectProblems = ?,
           ProjectSolutions = ?,
           ProjectAbstract = ?,
           OptionCode = ?,
           ProjectDissertation = ?,
           ProjectSourceCodes = ?,
           ProjectStatus = ?
       WHERE ProjectCode = ? AND StudentRegNumber = ?`,
      [
        ProjectName ? String(ProjectName).trim() : project.ProjectName,
        ProjectProblems ? String(ProjectProblems).trim() : project.ProjectProblems,
        ProjectSolutions ? String(ProjectSolutions).trim() : project.ProjectSolutions,
        ProjectAbstract ? String(ProjectAbstract).trim() : project.ProjectAbstract,
        OptionCode || project.OptionCode,
        dissertation !== undefined ? dissertation : project.ProjectDissertation,
        sourceCodes !== undefined ? sourceCodes : project.ProjectSourceCodes,
        nextStatus,
        projectCode,
        req.session.user.id
      ]
    );

    res.json({ message: 'Project proposal updated successfully.' });
  } catch (err) {
    next(err);
  }
});

// Student uploads final dissertation book & source codes upon completion / progress
router.post('/:code/deliverables', requireRole('Student'), uploadProjectFiles, async (req, res, next) => {
  try {
    const projectCode = req.params.code;
    const [rows] = await pool.query(
      'SELECT * FROM `Project` WHERE ProjectCode = ? AND StudentRegNumber = ?',
      [projectCode, req.session.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Project not found under your account.' });
    }

    const project = rows[0];
    if (project.ProjectStatus === 'Pending' || project.ProjectStatus === 'Rejected') {
      return res.status(400).json({
        error: 'Project must be approved before submitting final completion deliverables.'
      });
    }

    const { ProjectDissertationUrl, ProjectSourceCodesUrl, CompletionNote } = req.body;
    const dissertation = resolveFilePath(req, 'dissertation', ProjectDissertationUrl);
    const sourceCodes = resolveFilePath(req, 'sourceCodes', ProjectSourceCodesUrl);

    await pool.query(
      `UPDATE \`Project\`
       SET ProjectDissertation = ?,
           ProjectSourceCodes = ?
       WHERE ProjectCode = ?`,
      [
        dissertation !== undefined ? dissertation : project.ProjectDissertation,
        sourceCodes !== undefined ? sourceCodes : project.ProjectSourceCodes,
        projectCode
      ]
    );

    const note = CompletionNote && String(CompletionNote).trim()
      ? String(CompletionNote).trim()
      : 'Uploaded updated dissertation book and/or project source codes for supervisor review.';

    await pool.query(
      `INSERT INTO \`ProjectInteraction\`
        (ProjectCode, SenderRole, SenderIdentifier, SenderName, Stage, Message)
       VALUES (?, 'Student', ?, ?, 'Completion', ?)`,
      [projectCode, req.session.user.id, req.session.user.fullName, note]
    );

    res.json({ message: 'Deliverables saved and supervisor notified.' });
  } catch (err) {
    next(err);
  }
});

// Student deletes a project ONLY BEFORE approval
router.delete('/:code', requireRole('Student'), async (req, res, next) => {
  try {
    const projectCode = req.params.code;
    const [rows] = await pool.query(
      'SELECT ProjectCode, ProjectStatus FROM `Project` WHERE ProjectCode = ? AND StudentRegNumber = ?',
      [projectCode, req.session.user.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Project not found under your account.' });
    }

    if (!['Pending', 'Rejected'].includes(rows[0].ProjectStatus)) {
      return res.status(403).json({
        error: `Cannot delete project after approval (current status: ${rows[0].ProjectStatus}).`
      });
    }

    await pool.query('DELETE FROM `Project` WHERE ProjectCode = ? AND StudentRegNumber = ?', [
      projectCode,
      req.session.user.id
    ]);

    res.json({ message: 'Project proposal deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
