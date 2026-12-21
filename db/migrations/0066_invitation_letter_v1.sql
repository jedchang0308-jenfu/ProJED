-- A personal note belongs to the invite, never the URL or an external notification.
ALTER TABLE projed_core.board_invites
  ADD COLUMN invitation_message text CHECK (char_length(invitation_message) <= 500);
GRANT INSERT (invitation_message) ON projed_core.board_invites TO projed_runtime_disposable;
