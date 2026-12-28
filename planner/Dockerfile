FROM python:3.15-slim
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /bin/uv
# One thread of numpy for a calculation: two of them can go at the same time.
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 PATH=/src/.venv/bin:$PATH
WORKDIR /src
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY planner planner
RUN useradd -u 10001 app && mkdir /data && chown app /data
USER app
CMD ["uvicorn", "planner.app:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
