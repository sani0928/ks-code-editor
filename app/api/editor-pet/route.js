import { getDb } from '../../../lib/db.js';
import { getSessionUser, isSameOrigin, privateHeaders } from '../../../lib/memberAuth.js';
import { readJson } from '../../../lib/requestJson.js';
import { customization } from '../../../lib/petGrowth.js';
import { getGrowth, syncStudy, pat } from '../../../lib/petRewards.js';
import { defaults, petSettings } from '../../../lib/editorPet.js';

const reply = (payload, status = 200) => Response.json(payload, { status, headers: privateHeaders });
const fields = 'tier, pet_peak AS peak, pet_settings AS settings, pet_revision AS revision';

async function handle(request, write, action = false) {
  try {
    if (write && !isSameOrigin(request)) return reply({}, 403);
    const member = await getSessionUser(request);
    if (!member) return reply({}, 401);
    const memberId = member.solved_ac_id;
    const db = getDb();
    let [state] = (await db.query(`SELECT ${fields} FROM members WHERE solved_ac_id=$1`, [memberId])).rows;
    if (!state) return reply({}, 401);
    let promotion = null;
    let growth;
    if (write) {
      const { value, status } = await readJson(request, 1024);
      if (status) return reply({}, status);
      if (value?.memberId !== memberId || !state.tier) return reply({}, 403);
      if (action) {
        if (value.action === 'pat') await pat(db, memberId);
        else if (value.action === 'sync') {
          await syncStudy(db, memberId);
          const claim = await db.query(`UPDATE members SET pet_seen_peak = pet_peak
            WHERE solved_ac_id=$1 AND tier>0 AND pet_peak>pet_seen_peak
            AND (tier+4)/5=pet_peak RETURNING pet_peak`, [memberId]);
          promotion = claim.rows[0]?.pet_peak ?? null;
        } else return reply({}, 400);
        return reply({ memberId, promotion, growth: await getGrowth(db, memberId) });
      }
      growth = await getGrowth(db, memberId);
      const extra = customization(value.settings, growth.owned, state.settings);
      if (!extra) return reply({}, 400);
      const settings = petSettings(value.settings, state.peak);
      if (!settings || !Number.isSafeInteger(value.revision)) return reply({}, 400);
      [state] = (await db.query(`UPDATE members SET pet_settings=$2, pet_revision=pet_revision+1
        WHERE solved_ac_id=$1 AND tier>0 AND pet_revision=$3 RETURNING ${fields}`,
      [memberId, { ...settings, ...extra }, value.revision])).rows;
      if (!state) return reply({}, 409);
    }
    growth ??= state.tier ? await getGrowth(db, memberId) : null;
    const base = petSettings(state.settings, state.peak) ?? defaults;
    const extra = customization(state.settings, growth?.owned ?? ['none']);
    return reply({ memberId, ...state, growth, settings: { ...base, ...extra } });
  } catch {
    return reply({}, 503);
  }
}

export const GET = request => handle(request, false);
export const PUT = request => handle(request, true);
export const POST = request => handle(request, true, true);
