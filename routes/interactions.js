const express = require('express');
const { pool } = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

const router = express.Router();

async function verifyInteractionAccess(projectCode, user) {
  const [rows] = await pool.query(
    'SELECT ProjectCode, ProjectName, StudentRegNumber, AssignedSupervisorEmail, ProjectStatus FROM `Project` WHERE ProjectCode = ?',
    [projectCode]
  );
  if (rows.length === 0) return { error: 404, message: 'Project not found.' };

  const project = rows[0];
  if (user.role === 'Admin') return { project };
  if (user.role === 'Student' && project.StudentRegNumber === user.id) return { project };
  if (user.role === 'Supervisor' && project.AssignedSupervisorEmail === user.id) return { project };

  return { error: 403, message: 'You are not assigned to this project conversation.' };
}

router.get('/:code/interactions', requireAuth, async (req, res, next) => {
  try {
    const access = await verifyInteractionAccess(req.params.code, req.session.user);
    if (access.error) {
      return res.status(access.error).json({ error: access.message });
    }

    const [messages] = await pool.query(
      `SELECT * FROM \`ProjectInteraction\`
       WHERE ProjectCode = ?
       ORDER BY CreatedAt ASC, InteractionId ASC`,
      [req.params.code]
    );

    res.json({ project: access.project, messages });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:code/interactions',
  requireAuth,
  upload.single('attachment'),
  async (req, res, next) => {
    try {
      const access = await verifyInteractionAccess(req.params.code, req.session.user);
      if (access.error) {
        return res.status(access.error).json({ error: access.message });
      }

      const { Message, Stage } = req.body;
      if (!Message || !String(Message).trim()) {
        return res.status(400).json({ error: 'Message content is required.' });
      }

      const allowedStages = ['Proposal', 'Progress', 'Completion', 'Market'];
      const chosenStage = allowedStages.includes(Stage) ? Stage : 'Progress';
      const attachmentUrl = req.file ? `/uploads/attachments/${req.file.filename}` : null;

      const user = req.session.user;
      const [result] = await pool.query(
        `INSERT INTO \`ProjectInteraction\`
          (ProjectCode, SenderRole, SenderIdentifier, SenderName, Stage, Message, AttachmentUrl)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          req.params.code,
          user.role,
          user.id,
          user.fullName,
          chosenStage,
          String(Message).trim(),
          attachmentUrl
        ]
      );

      res.status(201).json({
        message: 'Message sent.',
        interactionId: result.insertId,
        attachmentUrl
      });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
