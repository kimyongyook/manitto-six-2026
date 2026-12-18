import nodemailer from "nodemailer";
import { parseMailFrom } from "./config";

export interface SmtpMailerConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export function createSmtpMailer(config: SmtpMailerConfig): (email: string, otp: string) => Promise<void> {
  if (
    !config.host || /[\r\n]/.test(config.host) ||
    ![465, 587].includes(config.port) || config.secure !== (config.port === 465) ||
    !config.user || !config.pass || !config.from || /[\r\n]/.test(config.from)
  ) {
    throw new Error("인증 메일 설정을 확인해 주세요.");
  }
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: !config.secure,
    auth: { user: config.user, pass: config.pass },
    tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    logger: false,
    debug: false,
    disableFileAccess: true,
    disableUrlAccess: true,
  });

  return async function sendCode(email, otp) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(otp)) {
      throw new Error("잘못된 인증 메일 요청이에요.");
    }
    try {
      await transport.sendMail({
        from: config.from,
        to: { name: "", address: email },
        subject: "[우리의 마니또] 로그인 인증 코드",
        text: `우리의 마니또 로그인 인증 코드: ${otp}\n\n5분 안에 입력해 주세요. 새 코드를 요청하면 이전 코드는 사용할 수 없어요.\n코드를 다른 사람에게 알려주지 마세요. 요청하지 않았다면 이 메일을 무시해 주세요.`,
        html: `<div lang="ko" style="font-family:Arial,sans-serif;line-height:1.7;color:#24372b"><p>우리의 마니또 로그인 인증 코드예요.</p><p style="font-size:32px;font-weight:bold;letter-spacing:8px">${otp}</p><p>5분 안에 입력해 주세요.<br>새 코드를 요청하면 이전 코드는 사용할 수 없어요.</p><p>코드를 다른 사람에게 알려주지 마세요.<br>요청하지 않았다면 이 메일을 무시해 주세요.</p></div>`,
      });
    } catch {
      // SMTP errors can contain addresses, credentials, or the message. Never rethrow them.
      throw new Error("인증 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  };
}

export interface ResendMailerConfig {
  apiKey: string;
  from: string;
}

export function createResendMailer(config: ResendMailerConfig): (email: string, otp: string) => Promise<void> {
  let from: string;
  try {
    if (!/^re_[a-z0-9_-]+$/i.test(config.apiKey)) throw new Error();
    from = parseMailFrom(config.from);
  } catch {
    throw new Error("인증 메일 설정을 확인해 주세요.");
  }

  return async function sendCode(email, otp) {
    if (!/^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/.test(email) || email.length > 254 || !/^\d{6}$/.test(otp)) {
      throw new Error("잘못된 인증 메일 요청이에요.");
    }
    try {
      // No redirects or automatic retries: a timed-out request may already have
      // been accepted. The auth layer applies durable quotas before calling us.
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          from,
          to: [email],
          subject: "[우리의 마니또] 로그인 인증 코드",
          text: `우리의 마니또 로그인 인증 코드: ${otp}\n\n5분 안에 입력해 주세요. 새 코드를 요청하면 이전 코드는 사용할 수 없어요.\n코드를 다른 사람에게 알려주지 마세요. 요청하지 않았다면 이 메일을 무시해 주세요.`,
          html: `<div lang="ko" style="font-family:Arial,sans-serif;line-height:1.7;color:#24372b"><p>우리의 마니또 로그인 인증 코드예요.</p><p style="font-size:32px;font-weight:bold;letter-spacing:8px">${otp}</p><p>5분 안에 입력해 주세요.<br>새 코드를 요청하면 이전 코드는 사용할 수 없어요.</p><p>코드를 다른 사람에게 알려주지 마세요.<br>요청하지 않았다면 이 메일을 무시해 주세요.</p></div>`,
        }),
      });
      if (!response.ok) throw new Error();
      const payload: unknown = await response.json();
      if (!payload || typeof payload !== "object" || !("id" in payload) ||
        typeof payload.id !== "string" || !payload.id.trim()) throw new Error();
    } catch {
      // Provider responses can contain addresses, credentials, or the message.
      // Discard them, including network/timeout errors, without logging.
      throw new Error("인증 메일을 보내지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  };
}
