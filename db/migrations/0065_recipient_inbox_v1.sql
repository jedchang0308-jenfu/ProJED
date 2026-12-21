-- Recipient refusal ends the same invitation as owner withdrawal.
ALTER TABLE projed_core.board_invites
  ADD COLUMN invitation_sender text,
  ADD COLUMN invitation_title text;
GRANT INSERT (invitation_sender, invitation_title) ON projed_core.board_invites TO projed_runtime_disposable;

CREATE POLICY invite_recipient_decline_v1 ON projed_core.board_invites
  FOR UPDATE TO projed_runtime_disposable
  USING (status = 'pending' AND expires_at > clock_timestamp()
    AND email = (SELECT lower(btrim(p.email)) FROM projed_core.profiles p
      WHERE p.id = projed_core.current_actor_user_id_v1()))
  WITH CHECK (status = 'revoked' AND revoked_at IS NOT NULL AND accepted_at IS NULL
    AND email = (SELECT lower(btrim(p.email)) FROM projed_core.profiles p
      WHERE p.id = projed_core.current_actor_user_id_v1()));
