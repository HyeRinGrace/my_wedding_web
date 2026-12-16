import {flush} from '../lib/calendar.mjs'
export const config={schedule:'*/10 * * * *'}
export default async function retry(){
  await flush()
  return new Response(null,{status:204})
}
