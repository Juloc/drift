-- The nickname of the profile is now the name the others see (the driver's name); the account's name stays private.
-- Until now it was kept but never shown, so somebody may have typed the account's own name there: such a nickname is cleared, and the
-- person drives under the neutral made-up name until they choose another one.
update drift_profile p set nick = null, nick_key = null from games_account a where a.id = p.user_id and (a.name_key = p.nick_key or lower(a.name) = lower(p.nick));
update drift_profile p set nick = null, nick_key = null from users u where u.id = p.user_id and lower(u.name) = lower(p.nick);
