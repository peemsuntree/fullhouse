#!/bin/sh
# Daily backup: database dump + private files, 30 days kept.
set -eu
stamp=$(date +%Y-%m-%d)
pg_dump -h db -U fh_owner -Fc fullhouse > "/backups/db-$stamp.dump"
tar -czf "/backups/files-$stamp.tgz" -C /data storage
find /backups -type f -mtime +30 -delete
echo "backup $stamp done"
