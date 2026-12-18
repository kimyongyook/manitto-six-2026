import nodemailer from "nodemailer";

// Read only injected environment variables. Never load local credential files.
let transport;
try {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || /[\r\n]/.test(host) || ![465, 587].includes(port) || !user || !pass) {
    throw new Error("Invalid SMTP configuration");
  }

  transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass },
    tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    logger: false,
    debug: false,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  // verify connects and authenticates; it never submits an email message.
  await transport.verify();
  process.stdout.write("SMTP 인증·TLS 연결 확인 성공 (메일 미발송).\n");
} catch {
  // Raw SMTP errors may contain credentials or addresses. Discard them entirely.
  process.stderr.write("SMTP 인증·TLS 연결 확인 실패. 설정을 확인해 주세요.\n");
  process.exitCode = 1;
} finally {
  try { transport?.close(); } catch { /* Do not expose transport errors. */ }
}
