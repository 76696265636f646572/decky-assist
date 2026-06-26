---
name: test-runner
description: How to run the Python backend tests in this repo
metadata: 
  node_type: memory
  type: project
  originSessionId: 3de81a2e-21b0-4a7b-8e09-1993db9b735c
---

There is no `python` on PATH (only `python3`), and `pytest` is installed only in the project virtualenv. Run the backend tests with:

```
.venv/bin/python -m pytest tests/ -q
```

The README's `python -m pytest tests/` does not work as-is in this environment.
