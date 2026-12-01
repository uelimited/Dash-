export const runtime='nodejs';
export const dynamic='force-dynamic';
// Retire old sign-in/session/OTP URLs without loading an email service.
function removed(){
  return Response.json({error:'Authentication has been removed from this local dashboard.'},
    {status:410,headers:{'Cache-Control':'no-store'}});
}
export {removed as GET,removed as POST};
