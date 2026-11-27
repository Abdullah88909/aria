#!/usr/bin/env python3
# Keep the Codex copy of the ARIA harness in step with the Claude copy.
# The Claude files are the source of truth.
#   --write  regenerate the Codex copies from the Claude files
#   --check  exit 1 if any Codex copy differs from what --write would produce
import pathlib
import re
import sys

# Repo root is the parent of this scripts/ folder.
ROOT = pathlib.Path(__file__).resolve().parent.parent


def split_frontmatter(text):
    # Read the --- block at the top of a markdown file into a dict, and keep the rest as the body.
    match = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    if not match:
        raise SystemExit("no frontmatter block found")
    fields = {}
    for line in match.group(1).splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            fields[key.strip()] = value.strip()
    return fields, text[match.end():]


def agent_toml(fields, body):
    # Build the Codex agent file: name, description, reasoning effort, then the body as developer instructions.
    lines = [f'name = "{fields["name"]}"', f'description = "{fields["description"]}"']
    if "effort" in fields:
        lines.append(f'model_reasoning_effort = "{fields["effort"]}"')
    lines.append('developer_instructions = """')
    return "\n".join(lines) + "\n" + body.rstrip("\n") + '"""\n'


def expected_files():
    # Yield (codex path, wanted text) for every Claude skill and agent.
    for skill in sorted((ROOT / ".claude/skills").glob("*/SKILL.md")):
        yield ROOT / ".agents/skills" / skill.parent.name / "SKILL.md", skill.read_text()
    for agent in sorted((ROOT / ".claude/agents").glob("*.md")):
        fields, body = split_frontmatter(agent.read_text())
        yield ROOT / ".codex/agents" / f"{agent.stem}.toml", agent_toml(fields, body)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "--check"
    if mode not in ("--write", "--check"):
        raise SystemExit("usage: harness-mirror.py --write | --check")

    drift = []
    for path, wanted in expected_files():
        current = path.read_text() if path.exists() else None
        if current == wanted:
            continue
        if mode == "--write":
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(wanted)
            print(f"wrote {path.relative_to(ROOT)}")
        else:
            drift.append(str(path.relative_to(ROOT)))

    if mode == "--check":
        if drift:
            print("DRIFT: Codex copy differs from Claude source (run scripts/harness-mirror.py --write):")
            for item in drift:
                print(f"  {item}")
            sys.exit(1)
        print("MIRROR PASS: Codex copies match the Claude skills and agents")


if __name__ == "__main__":
    main()
