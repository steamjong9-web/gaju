import {P as P0} from "./coverup-part0.js";
import {P as P1} from "./coverup-part1.js";
import {P as P2} from "./coverup-part2.js";
import {P as P3} from "./coverup-part3.js";
import {P as P4} from "./coverup-part4.js";
import {P as P5} from "./coverup-part5.js";
export async function onRequest() {
  const bin=atob(P0+P1+P2+P3+P4+P5);
  const bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  return new Response(bytes,{headers:{"Content-Type":"video/mp4","Cache-Control":"public, max-age=86400"}});
}
