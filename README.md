# RP Musanze College — RP/FYP PORTAL (`24RP01587`)

A full-stack **Node.js + Express + MySQL** web application for the **RP Musanze College Final Year Project Portal**, built for Registration Number **24RP01587**.

## Features Implemented

- **Student Portal**
  - Create account (`StudentRegNumber`, `StudentFirstName`, `StudentLastName`, `StudentGender`, `StudentEmail`, `StudentPhoneNumber`, `OptionCode`, `Password`) and log in using **Registration Number + Password**.
  - **Search Projects Done / Archive** across titles, codes, problems, solutions, abstracts, options, and statuses.
  - **Anti-Cloning / Redundancy Verification**: Checks proposed projects against existing `FYP` records and highlights similarity percentages and matched keywords.
  - **Submit Proposal** to Program, **Modify** or **Delete** proposals **strictly before approval** (`Pending` / `Rejected`).
  - **Upload Dissertation Book & Implemented Source Codes** after approval and interact directly with the assigned supervisor through project completion.
- **Program Admin (MIS Specialist / Coordinator) Flow**
  - Review submitted proposals with built-in originality check.
  - Approve or reject proposals with remarks and **assign a Supervisor**.
  - Manage Supervisors, Program Options, Departments, and view registered Students.
  - **Market Promotion & Follow-Up**: Track innovated projects through `Not Ready`, `Under Review`, `Promoted`, and `On Market` with promotion notes.
- **Supervisor Flow**
  - View assigned student projects, student contacts, dissertations, and source code deliverables.
  - Interact directly with students by project stage (`Proposal`, `Progress`, `Completion`, `Market`), including file attachments.
  - Update supervision progress (`Approved` -> `In Progress` -> `Completed`) and recommend projects for market review.

## Database Schema (`FYP`)

Defined in [database/fyp.sql](database/fyp.sql) and initialized automatically via [scripts/init-db.js](scripts/init-db.js):
- `Student` (`StudentRegNumber` PK, `StudentFirstName`, `StudentLastName`, `StudentGender`, `StudentEmail` UNIQUE, `StudentPhoneNumber` UNIQUE, `StudentPassword`, `OptionCode`)
- `Option` (`OptionCode` PK, `OptionName`, `StudnetRegNumber` FK)
- `Department` (`DepartmentCode` PK, `DepartmentName`, `OptionCode` FK)
- `Project` (`ProjectCode` PK, `ProjectName`, `ProjectProblems`, `ProjectSolutions`, `ProjectAbstract`, `ProjectDissertation`, `ProjectSourceCodes`, `OptionCode` FK, `StudentRegNumber` FK, `AssignedSupervisorEmail` FK, `ProjectStatus`, `MarketStatus`, `MarketNotes`, `ApprovalRemarks`)
- `Supervisor` (`SupervisorEmail` PK, `SpervisorFirstName`, `SupervisorLastName`, `SpervisorPhoneNumber`, `ProjectCode` FK, `SupervisorPassword`, `Specialization`)
- `ProgramAdmin` & `ProjectInteraction`

## Setup & Running

1. **Start MySQL** (e.g., open XAMPP Control Panel and start **MySQL**).
2. Configure `.env` if your MySQL credentials differ from defaults (`127.0.0.1:3306`, user `root`, empty password):
   ```bash
   cp .env.example .env
   ```
3. **Install dependencies** (already installed if `node_modules` is present):
   ```bash
   npm install
   ```
4. **Initialize the `FYP` database & seed demo data**:
   ```bash
   npm run init-db
   ```
5. **Start the Express server**:
   ```bash
   npm start
   ```
6. Open `http://localhost:3000` in your browser.

## Demo Accounts (seeded by `npm run init-db`)

| Role | Identifier | Password |
| :--- | :--- | :--- |
| **Student** | `24RP01587` | `Student@123` |
| **Supervisor** | `j.habimana@rpmusanze.ac.rw` | `Supervisor@123` |
| **Program Admin** | `admin` | `Admin@123` |
