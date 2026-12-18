// Server-only. No invitation is accepted unless a digest has been configured.
export const invitationDigest = process.env.OUTING_INVITATION_SHA256 ?? "";
