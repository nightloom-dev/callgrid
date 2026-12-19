-- Модератор по JWT (context.user.moderator) входит в комнату с лобби без стука (R-8, ADR-0004):
-- оператор, view-боты, человек. Стоковый mod_token_affiliation при активном лобби ход пропускает и ждёт
-- mod_token_lobby_bypass, которого в образе нет. Без флага (tool-боты) — стук в лобби, как раньше.
-- Приоритет -3: раньше проверки лобби (-4) и встроенной members-only (-5).
module:hook('muc-occupant-pre-join', function(event)
  local room, occupant, session = event.room, event.occupant, event.origin
  if not room:get_members_only() then return end
  local user = session and session.auth_token and session.jitsi_meet_context_user
  if user and (user.moderator == true or user.moderator == 'true') then
    room:set_affiliation(true, occupant.bare_jid, 'owner')
    occupant.role = 'moderator' -- роль считана до хука по пустой аффилиации (nil): без неё self-presence не уходит, вход висит
  end
end, -3)
