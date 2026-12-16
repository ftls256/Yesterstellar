// Project gravity into screen coordinates instead of rotating Euler angles.
// Euler beta/gamma swap and wrap near landscape; gravity stays continuous.
export function deviceScreenAngle({userAgent='',platform='',maxTouchPoints=0,legacyAngle,screenAngle,width,height}) {
  const appleMobile=/iPad|iPhone|iPod/.test(userAgent) || (platform==='MacIntel' && maxTouchPoints>1);
  // iPadOS (including desktop-site mode) can report a conflicting Screen angle.
  const primary=appleMobile ? legacyAngle : screenAngle;
  const fallback=appleMobile ? screenAngle : legacyAngle;
  const angle=Number.isFinite(primary) ? primary : Number.isFinite(fallback) ? fallback : width>height ? 90 : 0;
  return ((angle%360)+360)%360;
}
export function screenTilt(beta, gamma, angle = 0) {
  const rad=Math.PI/180;
  const bx=Math.cos(beta*rad)*Math.sin(gamma*rad);
  const by=-Math.sin(beta*rad);
  const cos=Math.cos(angle*rad),sin=Math.sin(angle*rad);
  return {x:bx*cos+by*sin,y:by*cos-bx*sin};
}
