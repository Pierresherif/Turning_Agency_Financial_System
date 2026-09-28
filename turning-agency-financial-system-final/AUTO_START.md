# Automatic startup

Use the launcher for your operating system. It installs project dependencies the first time, creates a local `.env` from `.env.example` when needed, starts the development server, and opens the app at `http://localhost:3000`.

## Windows

Double-click `start-app.bat`.

If Windows blocks the file, right-click it, select **Properties**, enable **Unblock**, and click **Apply**. Node.js 22+ must be installed from [nodejs.org](https://nodejs.org/).

## macOS

Double-click `start-app.command`. If macOS blocks it, open Terminal in the project folder and run:

```bash
chmod +x start-app.command start-app.sh
./start-app.command
```

## Linux

Open a terminal in the project folder and run:

```bash
chmod +x start-app.sh
./start-app.sh
```

The launcher keeps the server running in its terminal window. Close that terminal to stop the app.

## Database and authentication

The dashboard demo and local approval interaction work without credentials. To enable persistent database writes and OAuth authentication, fill in the generated `.env` file with the project's database and authentication values. Never share that file publicly.
