-- Written by hand: Prisma doesn't model triggers.
-- Every change to a user's notifications (new, read, dropped) wakes up the live bell streams
-- listening on "notification_changed"; the payload is the recipient's id. NOTIFY is delivered
-- on commit and Postgres merges identical ones within a transaction.
CREATE FUNCTION notify_notification_changed() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify('notification_changed', COALESCE(NEW."userId", OLD."userId"));
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER notification_changed
AFTER INSERT OR UPDATE OR DELETE ON "Notification"
FOR EACH ROW EXECUTE FUNCTION notify_notification_changed();
