import {P as P0} from "./hf-part0.js";
import {P as P1} from "./hf-part1.js";
import {P as P2} from "./hf-part2.js";
import {P as P3} from "./hf-part3.js";
import {P as P4} from "./hf-part4.js";
export async function onRequest() {
  const bin=atob(P0+P1+P2+P3+P4);
  const bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  return new Response(bytes,{headers:{"Content-Type":"video/mp4","Cache-Control":"public, max-age=86400"}});
}
