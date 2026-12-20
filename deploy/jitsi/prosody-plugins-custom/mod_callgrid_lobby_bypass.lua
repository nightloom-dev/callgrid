-- A moderator by JWT (context.user.moderator) enters a room with a lobby without knocking (R-8, ADR-0004):
-- the operator, view bots, the human. The stock mod_token_affiliation skips its turn when the lobby is active and waits for
-- mod_token_lobby_bypass, which is not in the image. Without the flag (tool bots): a lobby knock, as before.
-- Priority -3: before the lobby check (-4) and the built-in members-only check (-5).
module:hook('muc-occupant-pre-join', function(event)
  local room, occupant, session = event.room, event.occupant, event.origin
  if not room:get_members_only() then return end
  local user = session and session.auth_token and session.jitsi_meet_context_user
  if user and (user.moderator == true or user.moderator == 'true') then
    room:set_affiliation(true, occupant.bare_jid, 'owner')
    occupant.role = 'moderator' -- the role was read before the hook from an empty affiliation (nil): without it self-presence is not sent and the join hangs
  end
end, -3)
