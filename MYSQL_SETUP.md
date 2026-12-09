# Connect Tajiri POS to MySQL

The Electron desktop app starts the local Express API and serves the frontend
from it. MySQL is required for business signup and MySQL-backed staff
authentication. Do not open `index.html` directly as a `file://` URL when
testing that API.

## 1. Create the database and an application user

Run this in MySQL Workbench or a MySQL command prompt, changing the example
password before running it:

```sql
CREATE DATABASE tajiri_pos
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE USER 'tajiri_app'@'localhost' IDENTIFIED BY 'replace-with-a-strong-password';
GRANT SELECT, INSERT, UPDATE, CREATE, ALTER
  ON tajiri_pos.* TO 'tajiri_app'@'localhost';
```

The auth server creates and updates the `users` and `businesses` tables at
startup, and adds a nullable `business_id` column to `users`. Keep the database
password private; do not put it in frontend JavaScript or commit it.

## 2. Configure the connection

Copy `.env.example` to `.env` in the project root and set `DB_PASSWORD` to the
password chosen above. Set `DB_HOST` to `127.0.0.1` for a local MySQL service,
or to the host name supplied by your database provider. Set `DB_PORT` if the
server does not use port `3306`.

The `.env` file is excluded from Git and from the packaged Electron app.
For an installed Electron build, put the same `.env` file in the application's
user-data folder. If configuration is missing, the startup error displays the
exact path; on Windows it is under `%APPDATA%`.

## 3. Install and run

From the project root, run:

```powershell
npm install
npm start
```

The desktop app opens while MySQL initialization runs in the background. The
server also serves the web UI at `http://127.0.0.1:3001/` when run directly
with `npm run auth`.

New businesses can register through the eight-step signup page. The first
signup creates an admin owner and stores the business preferences in MySQL.
Signup is rate-limited per client IP. Hosted static sites must route
same-origin `/api/*` requests to the deployed Express service over HTTPS.

Alternatively, to provision an administrator without using the signup page,
keep `npm run auth` running, open a second terminal in the project folder, and run:

```powershell
npm run admin:create
```

The command prompts for the admin details and a masked password. It only
creates an account when the MySQL `users` table is empty. Existing admins can
create cashier accounts from the Staff panel after signing in.

An Admin can create cashier logins from the Staff panel. The Admin must
re-enter their MySQL account password to authorize creation. New cashier
passwords are hashed by the server and are not stored in browser storage.

## Troubleshooting

- **Missing database settings:** confirm `.env` is in the project root and
  contains all five `DB_*` values.
- **Connection refused:** start the MySQL service and check `DB_HOST` and
  `DB_PORT`.
- **Access denied:** verify the MySQL user password and grant it access from
  the configured host (the SQL above creates a local-only user).
- **Account already registered:** MySQL user records are independent of
  Firebase Authentication accounts and browser-local profiles.
