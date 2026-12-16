/** Minimal route to verify Vercel functions + routing (bypasses Nest). */
export default function handler(_req, res) {
  res.status(200).json({ ok: true, service: 'qrew-api-shell' });
}