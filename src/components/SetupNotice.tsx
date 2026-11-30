export default function SetupNotice({ message }: { message: string }) {
  return (
    <div className="grid min-h-screen place-items-center px-4">
      <div className="max-w-lg rounded-2xl border border-warn/40 bg-panel p-6">
        <h1 className="text-xl font-bold">Website setup needed</h1>
        <p className="mt-3 text-sm text-fg/90">{message}</p>
        <p className="mt-4 text-xs text-mute">
          Settings go in the .env file: DB_HOST, DB_NAME, DB_USER, DB_PASSWORD, ADMIN_PHONE, ADMIN_PASSWORD, CRON_SECRET. Restart the app after changing it. See README.txt.
        </p>
      </div>
    </div>
  );
}
