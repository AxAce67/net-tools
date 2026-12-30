import { isDiagnosticError, type DiagnosticError } from '../diagnostics.ts';

// Preserve specific public failures through wrapped network errors. Internal
// messages, including host names and upstream error text, stay on the server.
export function reasonOf(error: unknown, fallback: DiagnosticError): DiagnosticError {
  const seen = new Set<Error>();
  let reason: DiagnosticError | undefined;
  for (let e = error; e instanceof Error && !seen.has(e); e = e.cause) {
    seen.add(e);
    if (e.message === 'blocked_address') return 'blocked_address';
    if (reason) continue;
    const text = `${(e as NodeJS.ErrnoException).code ?? ''} ${e.message}`;
    if (/ENOTFOUND|ENODATA|no_address|unknown_name/.test(text)) reason = 'unknown_name';
    else if (isDiagnosticError(e.message)) reason = e.message;
    else if (/CERT|SELF_SIGNED|UNABLE_TO_(VERIFY|GET_ISSUER)/.test(text)) reason = 'certificate_invalid';
  }
  return reason ?? fallback;
}
