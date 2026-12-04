# Employee Time Management System

A web application for employee attendance and working-hour tracking. Employees can create an account, clock in and out, review their attendance history and export their records. Admins can manage the employee directory.

## Features

- Employee registration and login
- Password hashing with bcrypt
- JWT-based authentication
- Clock-in and clock-out tracking
- Daily and weekly working-hour summaries
- Attendance history with CSV export
- Admin dashboard to add and remove employees
- MongoDB storage
- Responsive layout for desktop and mobile

## Tech Stack

- HTML, CSS and JavaScript
- Node.js and Express
- MongoDB and Mongoose
- JWT and bcryptjs

## Requirements

- Node.js 18 or newer
- MongoDB local instance or MongoDB Atlas database
- npm

## Run Locally

1. Download or clone this repository.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Create a `.env` file in the project root using `.env.example` as a guide.
4. Add your MongoDB connection string and a long random JWT secret.
5. Set an admin email and password in `.env` if you want to use the employee management section.
6. Start the app:

   ```bash
   npm start
   ```

7. Open `http://localhost:5000` in your browser.

For development with automatic server restart, run `npm run dev`.

## Admin Setup

On the first server start, the application creates an admin account when `ADMIN_EMAIL` and `ADMIN_PASSWORD` are set and that email is not already registered. Keep these credentials private and change the sample values before running the application.

New accounts created through the registration form have the employee role. Admins can add employee accounts from the dashboard.

## Main API Routes

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create an employee account |
| POST | `/api/auth/login` | Log in |
| GET | `/api/auth/me` | Get the current account |
| GET | `/api/time/status` | Check current clock-in status |
| POST | `/api/time/clock-in` | Start a work session |
| POST | `/api/time/clock-out` | End a work session |
| GET | `/api/time/entries` | Get personal attendance history |
| GET | `/api/admin/employees` | List employees (admin) |
| POST | `/api/admin/employees` | Add an employee (admin) |
| DELETE | `/api/admin/employees/:id` | Remove an employee (admin) |

## Notes

- Attendance data is stored in MongoDB and is linked to the logged-in account.
- The browser stores the login token; passwords are never stored in browser storage.
- Configure your own database and admin credentials. Do not upload `.env` or database credentials to GitHub.
