import nodemailer from "nodemailer";
import { parseMailFrom } from "./config";
import type { ResendMailerConfig, SmtpMailerConfig } from "./mailer";

type DailyQuestMailConfig = ({ provider: "smtp" } & SmtpMailerConfig) | ({ provider: "resend" } & ResendMailerConfig);
export type DailyQuestNotificationSender = (email: string, deliveryId: string, day: string) => Promise<void>;

const MAIL_ERROR = "일일 퀘스트 알림 메일을 보내지 못했어요.";
const SETUP_ERROR = "일일 퀘스트 알림 설정을 확인해 주세요.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>,;:\"]+@[^\s@<>,;:\"]+\.[^\s@<>,;:\"]+$/;

function escapeHtml(value: string) {
  return value.replace(/[&<>\"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '\"': "&quot;" })[character]!);
}

/** Notification only: never accept a mission, participant name, or pairing. */
export function dailyQuestMailContent(baseURL: string, day: string) {
  let base: URL;
  try {
    base = new URL(baseURL);
    const local = ["127.0.0.1", "localhost", "[::1]"].includes(base.hostname);
    if (base.protocol !== "https:" && !(local && base.protocol === "http:")) throw new Error();
    if (base.username || base.password || base.pathname !== "/" || base.search || base.hash || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error();
  } catch { throw new Error(SETUP_ERROR); }
  const url = `${base.origin}/#daily-quest`;
  const feedbackUrl = `${base.origin}/#daily-quest-feedback`;
  return {
    subject: "[우리의 마니또] 오늘의 일일 퀘스트가 도착했어요",
    text: `${day} · 마니또 미션이 발생했어요. 일일 퀘스트를 수행하세요.\n\n홈페이지에 로그인하고 ‘미션 열어보기’를 눌러 오늘의 미션을 확인해 주세요.\n${url}\n\n이 미션 어땠나요? 어려웠거나 설명이 모호했다면, 미션을 열고 피드백을 남겨 주세요.\n${feedbackUrl}\n\n메일에는 상대나 미션 내용이 표시되지 않아요. 편안한 마음으로 작은 다정함을 전해 보세요.`,
    html: `<div lang="ko" style="font-family:Arial,sans-serif;line-height:1.8;color:#24372b;max-width:480px;margin:24px auto;padding:28px;background:#f7f5ec;border:1px solid #d9decb;border-radius:16px"><p style="font-size:12px;color:#727c65">${day} · 우리의 마니또</p><h1 style="font-size:23px">오늘의 작은 다정함이 도착했어요.</h1><p>마니또 미션이 발생했어요.<br>오늘의 일일 퀘스트를 수행해 보세요.</p><p>홈페이지에 로그인한 뒤<br><strong>‘미션 열어보기’</strong>를 눌러 확인해 주세요.</p><p><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;background:#45634b;color:#fff;border-radius:8px;text-decoration:none">마니또 홈페이지로 가기</a></p><p style="font-size:13px">이 미션 어땠나요? 어려웠거나 설명이 모호했다면 알려 주세요.<br><a href="${escapeHtml(feedbackUrl)}" style="color:#45634b;text-underline-offset:3px">미션을 열고 피드백 남기기</a></p><p style="font-size:12px;color:#727c65">메일에는 상대나 미션 내용이 표시되지 않아요.<br>편안한 마음으로 작은 다정함을 전해 보세요.</p></div>`,
  };
}

export function createDailyQuestMailer(config: DailyQuestMailConfig, baseURL: string): DailyQuestNotificationSender {
  // Validate static content before the durable outbox is claimed.
  dailyQuestMailContent(baseURL, "2026-11-11");
  if (config.provider === "smtp") {
    if (!config.host || /[\r\n]/.test(config.host) || ![465, 587].includes(config.port) ||
      config.secure !== (config.port === 465) || !config.user || !config.pass || !config.from || /[\r\n]/.test(config.from)) {
      throw new Error(SETUP_ERROR);
    }
    const transport = nodemailer.createTransport({
      host: config.host, port: config.port, secure: config.secure,
      requireTLS: !config.secure, auth: { user: config.user, pass: config.pass },
      tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
      connectionTimeout: 8_000, greetingTimeout: 8_000, socketTimeout: 15_000,
      logger: false, debug: false, disableFileAccess: true, disableUrlAccess: true,
    });
    return async (email, deliveryId, day) => {
      if (!EMAIL.test(email) || email.length > 254 || !UUID.test(deliveryId)) throw new Error(MAIL_ERROR);
      const content = dailyQuestMailContent(baseURL, day);
      try {
        // Exactly one SMTP attempt. A network timeout can mean Gmail already
        // accepted the message; neither transport pooling nor retries are used.
        const result = await transport.sendMail({
          from: config.from, to: { name: "", address: email }, ...content,
          messageId: `<daily-quest-${deliveryId}@${new URL(baseURL).hostname}>`,
        });
        if (!result.accepted?.some(address => address.toLowerCase() === email.toLowerCase())) {
          throw new Error(MAIL_ERROR);
        }
      } catch {
        // Never propagate provider errors: they can contain credentials,
        // recipient addresses, and message bodies.
        throw new Error(MAIL_ERROR);
      }
    };
  }
  let from: string;
  try {
    if (!/^re_[a-z0-9_-]+$/i.test(config.apiKey)) throw new Error();
    from = parseMailFrom(config.from);
  } catch { throw new Error(SETUP_ERROR); }
  return async (email, deliveryId, day) => {
    if (!EMAIL.test(email) || email.length > 254 || !UUID.test(deliveryId)) throw new Error(MAIL_ERROR);
    const content = dailyQuestMailContent(baseURL, day);
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `daily-quest-${deliveryId}` },
        body: JSON.stringify({ from, to: [email], ...content }),
      });
      if (!response.ok) throw new Error();
      const result: unknown = await response.json();
      if (!result || typeof result !== "object" || !("id" in result) || typeof result.id !== "string" || !result.id.trim()) throw new Error();
    } catch { throw new Error(MAIL_ERROR); }
  };
}
