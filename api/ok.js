/** Minimal route to verify Vercel functions + routing (bypasses Nest). */
export default function handler(_req, res) {
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=300');
  res.status(200).json({ ok: true, service: 'qrew-api-shell' });
}