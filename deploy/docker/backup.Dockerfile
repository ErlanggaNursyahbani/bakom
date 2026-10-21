# syntax=docker/dockerfile:1.10
# pg_dump (same major as the server) -> age encryption -> S3-compatible bucket. Build context: deploy/.
# Same base as the postgres service so pg_dump/pg_restore always match the server major (16).
FROM postgres:16.15-alpine
RUN apk add --no-cache age aws-cli tzdata
COPY backup/backup.sh backup/restore.sh /usr/local/bin/
# Scratch for dump/encrypt before upload; the named volume inherits this ownership on first mount.
RUN mkdir /scratch && chown postgres:postgres /scratch
ENV HOME=/tmp
USER postgres
ENTRYPOINT []
HEALTHCHECK --interval=5m --timeout=10s CMD ["sh", "-c", "test ! -e /tmp/backup_failed"]
CMD ["backup.sh", "schedule"]
