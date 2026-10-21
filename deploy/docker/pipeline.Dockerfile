# syntax=docker/dockerfile:1.10
# Bakom COMINT pipeline (Python). Build context: repo root.
#   docker build -f deploy/docker/pipeline.Dockerfile -t bakom/pipeline .
# Default command `bakom-pipeline serve` = long-running Prefect 3 runner that registers the scheduled
# flows against the self-hosted Prefect server (see docker-compose.prod.yml). One-off runs:
#   docker compose run --rm pipeline <subcommand>

ARG PYTHON_IMAGE=python:3.14.8-slim-bookworm

FROM ${PYTHON_IMAGE} AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH
WORKDIR /src
COPY pipeline/ ./
# Prefer a hash-pinned lock when the pipeline ships one; otherwise resolve from pyproject.toml.
RUN if [ -f requirements.lock ]; then \
      pip install --require-hashes -r requirements.lock && pip install --no-deps . ; \
    else \
      pip install . ; \
    fi

FROM ${PYTHON_IMAGE} AS runtime
RUN useradd --system --uid 10001 --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin pipeline \
 && mkdir -p /data/raw && chown 10001:10001 /data/raw
COPY --from=build /opt/venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    HOME=/tmp \
    BAKOM_RAW_DIR=/data/raw
WORKDIR /tmp
USER 10001:10001
ENTRYPOINT ["bakom-pipeline"]
CMD ["serve"]
