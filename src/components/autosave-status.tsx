export function AutosaveStatus({ status, error }: { status: string; error: string }) {
  return <>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}{status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}</>;
}