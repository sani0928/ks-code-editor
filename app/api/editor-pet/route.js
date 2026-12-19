import { getDb } from '../../../lib/db.js';
import { getSessionUser, isSameOrigin, privateHeaders } from '../../../lib/memberAuth.js';
import { readJson } from '../../../lib/requestJson.js';
import { defaults, petSettings } from '../../../lib/editorPet.js';

const reply = (payload, status = 200) => Response.json(payload, { status, headers: privateHeaders });
const fields = 'tier, pet_peak AS peak, pet_settings AS settings, pet_revision AS revision';

async function handle(request, write) {
  try {
    if (write && !isSameOrigin(request)) return reply({}, 403);
    const member = await getSessionUser(request);
    if (!member) return reply({}, 401);
    const memberId = member.solved_ac_id;
    const db = getDb();
    let [state] = (await db.query(`SELECT ${fields} FROM members WHERE solved_ac_id=$1`, [memberId])).rows;
    if (!state) return reply({}, 401);
    if (write) {
      const { value, status } = await readJson(request, 1024);
      if (status) return reply({}, status);
      if (value?.memberId !== memberId || !state.tier) return reply({}, 403);
      const settings = petSettings(value.settings, state.peak);
      if (!settings || !Number.isSafeInteger(value.revision)) return reply({}, 400);
      [state] = (await db.query(`UPDATE members SET pet_settings=$2, pet_revision=pet_revision+1
        WHERE solved_ac_id=$1 AND tier>0 AND pet_revision=$3 RETURNING ${fields}`,
      [memberId, settings, value.revision])).rows;
      if (!state) return reply({}, 409);
    }
    return reply({ memberId, ...state, settings: petSettings(state.settings, state.peak) ?? defaults });
  } catch {
    return reply({}, 503);
  }
}

export const GET = request => handle(request, false);
export const PUT = request => handle(request, true);
