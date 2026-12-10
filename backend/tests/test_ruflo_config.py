"""Guards for the project-level RuFlo integration. Static checks of committed config; they do not run RuFlo."""
import json, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parents[2]
S = json.loads((ROOT / ".claude/settings.json").read_text())
M = json.loads((ROOT / ".mcp.json").read_text())["mcpServers"]["claude-flow"]
PKG = json.loads((ROOT / "package.json").read_text())

def test_version_is_pinned_exactly():
    assert re.fullmatch(r"\d+\.\d+\.\d+", PKG["devDependencies"]["ruflo"])           # no ^, ~ or @latest
    assert M["command"] == "node" and "ruflo@latest" not in json.dumps(M)            # runs the local pinned binary

def test_telemetry_and_external_sync_off():
    for env in (S["env"], M["env"]):
        assert env["RUFLO_FUNNEL"] == "0" and env["RUFLO_NO_SKILLS_SH"] == "1"
    assert "enabledPlugins" not in S and "extraKnownMarketplaces" not in S           # no unscanned third-party plugins
    assert "federation" not in M["env"].get("CLAUDE_FLOW_MCP_TOOLS", "") and "managed_agent" not in M["env"]["CLAUDE_FLOW_MCP_TOOLS"]

def test_approval_required_for_external_and_irreversible_actions():
    ask = " ".join(S["permissions"]["ask"])
    for must in ("mcp__Tsenta__apply-to-job", "mcp__Tsenta__submit-resume", "mcp__Tsenta__reply-to-inbox-message", "Bash(elsewhere approve*)", "Bash(elsewhere authorize*)", "Bash(git push*)", "Gmail"):
        assert must in ask, must
    assert not any("approve" in a or "authorize" in a for a in S["permissions"]["allow"])

def test_private_data_denied_to_agents():
    deny = S["permissions"]["deny"]
    assert "Read(./data/**)" in deny and "Read(./.env)" in deny

def test_agent_economy_limits():
    assert S["claudeFlow"]["swarm"]["maxAgents"] <= 4 and M["env"]["CLAUDE_FLOW_MAX_AGENTS"] == "4"
    assert S["claudeFlow"]["daemon"]["autoStart"] is False and S["claudeFlow"]["agentTeams"]["enabled"] is False

def test_specialist_agents_are_least_privilege():
    d = ROOT / ".claude/agents/elsewhere"; tools = {}
    for f in d.glob("*.md"):
        fm = f.read_text().split("---")[1]; tools[f.stem] = re.search(r"tools: (.*)", fm).group(1)
    assert set(tools) == {"researcher", "reasoner", "verifier", "email-manager", "executor"}
    for name in ("researcher", "reasoner", "email-manager"):                        # read-only roles
        assert not re.search(r"\b(Edit|Write|Bash)\b", tools[name]), name
    assert "send" not in tools["email-manager"].lower()
    assert "git push" not in tools["executor"]

def test_runtime_state_not_committable():
    gi = (ROOT / ".gitignore").read_text()
    for p in (".swarm/", ".claude-flow/data/", "data/", ".env"):
        assert p in gi, p


def test_minimal_mcp_tool_profile_and_runtime_limits():
    env = M["env"]
    tools = set(env["CLAUDE_FLOW_MCP_TOOLS"].split(","))
    assert tools == {"memory_store", "memory_retrieve", "memory_search", "memory_list", "memory_stats", "hooks_route",
                     "hooks_model-route", "hooks_post-task", "hooks_model-outcome"}
    risky = ("agent_", "swarm_", "workflow_", "session_", "task_", "agenticow_", "embeddings_", "hooks_worker", "hooks_transfer",
             "hooks_codemod", "hooks_fast-apply", "memory_import", "memory_export", "memory_delete")
    assert not [t for t in tools if t.startswith(risky)]
    assert env["RUFLO_AI_BUDGET_DIR"] == ".claude-flow/budget"
    assert int(env["RUFLO_AI_MAX_CONCURRENT"]) == 1 and int(env["RUFLO_AI_MAX_PER_HOUR"]) <= 2 and int(env["RUFLO_AI_MAX_PER_DAY"]) <= 8
    assert ".claude-flow/budget/" in (ROOT / ".gitignore").read_text()
