/** Which ports the two dev servers take, decided in one place so the UI's
 *  proxy and the API it proxies to can never disagree.
 *
 *  Normally 5173 and 4321. When something assigns a port instead — a harness
 *  running two checkouts, or two chats, at once — it arrives as `PORT`, and the
 *  API moves with it rather than staying on a fixed port a neighbour already
 *  holds. The offset is wide enough that an API port cannot land on another
 *  assignment's UI port. */
const assigned = Number(process.env.PORT) || 0;

export const UI_PORT = assigned || 5173;
export const API_PORT = Number(process.env.PMA_PORT) || (assigned ? assigned + 1000 : 4321);
