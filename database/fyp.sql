-- RP Musanze College Final Year Project Portal (RP/FYP PORTAL)
-- Database: FYP
-- Project / Registration Number: 24RP01587

CREATE DATABASE IF NOT EXISTS `FYP`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `FYP`;

-- 1. Student Table
CREATE TABLE IF NOT EXISTS `Student` (
  `StudentRegNumber` VARCHAR(30) NOT NULL,
  `StudentFirstName` VARCHAR(100) NOT NULL,
  `StudentLastName` VARCHAR(100) NOT NULL,
  `StudentGender` ENUM('Male', 'Female', 'Other') NOT NULL,
  `StudentEmail` VARCHAR(150) NOT NULL,
  `StudentPhoneNumber` VARCHAR(30) NOT NULL,
  `StudentPassword` VARCHAR(255) NOT NULL,
  `OptionCode` VARCHAR(30) NULL,
  `CreatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`StudentRegNumber`),
  UNIQUE KEY `uq_student_email` (`StudentEmail`),
  UNIQUE KEY `uq_student_phone` (`StudentPhoneNumber`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Option Table (Note: Option is a MySQL reserved word, always quote with backticks)
CREATE TABLE IF NOT EXISTS `Option` (
  `OptionCode` VARCHAR(30) NOT NULL,
  `OptionName` VARCHAR(150) NOT NULL,
  `StudnetRegNumber` VARCHAR(30) NULL,
  PRIMARY KEY (`OptionCode`),
  KEY `fk_option_student` (`StudnetRegNumber`),
  CONSTRAINT `fk_option_student`
    FOREIGN KEY (`StudnetRegNumber`) REFERENCES `Student` (`StudentRegNumber`)
    ON DELETE SET NULL
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Department Table
CREATE TABLE IF NOT EXISTS `Department` (
  `DepartmentCode` VARCHAR(30) NOT NULL,
  `DepartmentName` VARCHAR(150) NOT NULL,
  `OptionCode` VARCHAR(30) NULL,
  PRIMARY KEY (`DepartmentCode`),
  KEY `fk_department_option` (`OptionCode`),
  CONSTRAINT `fk_department_option`
    FOREIGN KEY (`OptionCode`) REFERENCES `Option` (`OptionCode`)
    ON DELETE SET NULL
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Project Table
CREATE TABLE IF NOT EXISTS `Project` (
  `ProjectCode` VARCHAR(40) NOT NULL,
  `ProjectName` VARCHAR(200) NOT NULL,
  `ProjectProblems` TEXT NOT NULL,
  `ProjectSolutions` TEXT NOT NULL,
  `ProjectAbstract` TEXT NOT NULL,
  `ProjectDissertation` VARCHAR(255) NULL,
  `ProjectSourceCodes` VARCHAR(255) NULL,
  `OptionCode` VARCHAR(30) NOT NULL,
  `StudentRegNumber` VARCHAR(30) NULL,
  `AssignedSupervisorEmail` VARCHAR(150) NULL,
  `ProjectStatus` ENUM('Pending', 'Approved', 'Rejected', 'In Progress', 'Completed') NOT NULL DEFAULT 'Pending',
  `MarketStatus` ENUM('Not Ready', 'Under Review', 'Promoted', 'On Market') NOT NULL DEFAULT 'Not Ready',
  `MarketNotes` TEXT NULL,
  `ApprovalRemarks` TEXT NULL,
  `CreatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`ProjectCode`),
  KEY `fk_project_option` (`OptionCode`),
  KEY `fk_project_student` (`StudentRegNumber`),
  KEY `idx_project_supervisor` (`AssignedSupervisorEmail`),
  CONSTRAINT `fk_project_option`
    FOREIGN KEY (`OptionCode`) REFERENCES `Option` (`OptionCode`)
    ON DELETE RESTRICT
    ON UPDATE CASCADE,
  CONSTRAINT `fk_project_student`
    FOREIGN KEY (`StudentRegNumber`) REFERENCES `Student` (`StudentRegNumber`)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Supervisor Table (preserving exact PDF column names)
CREATE TABLE IF NOT EXISTS `Supervisor` (
  `SupervisorEmail` VARCHAR(150) NOT NULL,
  `SpervisorFirstName` VARCHAR(100) NOT NULL,
  `SupervisorLastName` VARCHAR(100) NOT NULL,
  `SpervisorPhoneNumber` VARCHAR(30) NOT NULL,
  `ProjectCode` VARCHAR(40) NULL,
  `SupervisorPassword` VARCHAR(255) NOT NULL,
  `Specialization` VARCHAR(150) NULL,
  PRIMARY KEY (`SupervisorEmail`),
  KEY `fk_supervisor_project` (`ProjectCode`),
  CONSTRAINT `fk_supervisor_project`
    FOREIGN KEY (`ProjectCode`) REFERENCES `Project` (`ProjectCode`)
    ON DELETE SET NULL
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Add FK from Project.AssignedSupervisorEmail -> Supervisor.SupervisorEmail
ALTER TABLE `Project`
  ADD CONSTRAINT `fk_project_assigned_supervisor`
    FOREIGN KEY (`AssignedSupervisorEmail`) REFERENCES `Supervisor` (`SupervisorEmail`)
    ON DELETE SET NULL
    ON UPDATE CASCADE;

-- 6. Program Admin Table (for Program Coordinator / MIS Specialist flow)
CREATE TABLE IF NOT EXISTS `ProgramAdmin` (
  `AdminId` INT NOT NULL AUTO_INCREMENT,
  `AdminUsername` VARCHAR(60) NOT NULL,
  `AdminFullName` VARCHAR(150) NOT NULL,
  `AdminEmail` VARCHAR(150) NOT NULL,
  `DepartmentCode` VARCHAR(30) NULL,
  `AdminPassword` VARCHAR(255) NOT NULL,
  PRIMARY KEY (`AdminId`),
  UNIQUE KEY `uq_admin_username` (`AdminUsername`),
  UNIQUE KEY `uq_admin_email` (`AdminEmail`),
  KEY `fk_admin_department` (`DepartmentCode`),
  CONSTRAINT `fk_admin_department`
    FOREIGN KEY (`DepartmentCode`) REFERENCES `Department` (`DepartmentCode`)
    ON DELETE SET NULL
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Project Interaction Table (Direct Student <-> Supervisor <-> Program communication)
CREATE TABLE IF NOT EXISTS `ProjectInteraction` (
  `InteractionId` INT NOT NULL AUTO_INCREMENT,
  `ProjectCode` VARCHAR(40) NOT NULL,
  `SenderRole` ENUM('Student', 'Supervisor', 'Admin') NOT NULL,
  `SenderIdentifier` VARCHAR(150) NOT NULL,
  `SenderName` VARCHAR(150) NOT NULL,
  `Stage` ENUM('Proposal', 'Progress', 'Completion', 'Market') NOT NULL DEFAULT 'Progress',
  `Message` TEXT NOT NULL,
  `AttachmentUrl` VARCHAR(255) NULL,
  `CreatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`InteractionId`),
  KEY `fk_interaction_project` (`ProjectCode`),
  CONSTRAINT `fk_interaction_project`
    FOREIGN KEY (`ProjectCode`) REFERENCES `Project` (`ProjectCode`)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
