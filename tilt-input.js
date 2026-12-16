// Project gravity into screen coordinates instead of rotating Euler angles.
// Euler beta/gamma swap and wrap near landscape; gravity stays continuous.
export function screenTilt(beta, gamma, angle = 0) {
  const rad=Math.PI/180;
  const bx=Math.cos(beta*rad)*Math.sin(gamma*rad);
  const by=-Math.sin(beta*rad);
  const cos=Math.cos(angle*rad),sin=Math.sin(angle*rad);
  return {x:bx*cos+by*sin,y:by*cos-bx*sin};
}
