export function ErrorText({ children }: { children: string | null }) {
  return (
    <p className="min-h-6 text-destructive-foreground" role="alert">
      {children}
    </p>
  );
}
