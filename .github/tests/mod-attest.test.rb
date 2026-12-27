require "json"
require "minitest/autorun"
require "open3"
require "tmpdir"
require "yaml"

class ModAttestTest < Minitest::Test
  WORKFLOW = File.expand_path("../workflows/mod-attest.yml", __dir__)
  SHA = "a" * 64

  def run_attest(response, exit_code)
    Dir.mktmpdir("mod-attest-test") do |dir|
      bin = File.join(dir, "bin")
      Dir.mkdir(bin)
      File.write(File.join(bin, "curl"), "#!/bin/sh\nprintf '%s\\n' '{\"value\":\"test-token\"}'\n")
      File.write(File.join(bin, "node"), "#!/bin/sh\nprintf '%s\\n' \"$MOCK_RESULT\"\nexit \"$MOCK_EXIT\"\n")
      File.chmod(0o755, File.join(bin, "curl"))
      File.chmod(0o755, File.join(bin, "node"))
      File.write(File.join(dir, "checks.json"), JSON.generate(archives: [{ mod: "ftp", version: "0.2.0", sha256: SHA }]))
      steps = YAML.load_file(WORKFLOW).fetch("jobs").fetch("attest").fetch("steps")
      script = steps.find { |step| step["id"] == "attest" }.fetch("run")
      env = {
        "PATH" => "#{bin}:#{ENV.fetch("PATH")}",
        "RUNNER_TEMP" => dir, "DRY" => "false", "TG_PROXY_ADMIN_KEY" => "test-key",
        "ACTIONS_ID_TOKEN_REQUEST_TOKEN" => "test-request-token", "ACTIONS_ID_TOKEN_REQUEST_URL" => "https://example.invalid",
        "SOURCE" => "https://github.com/example/mod", "TAG" => "v0.2.0",
        "MOCK_RESULT" => response, "MOCK_EXIT" => exit_code.to_s,
      }
      out, err, status = Open3.capture3(env, "bash", "-e", "-o", "pipefail", "-c", script)
      [out + err, status.exitstatus, File.read(File.join(dir, "rows"))]
    end
  end

  def test_cli_json_error_is_visible_and_fails_without_success_row
    response = JSON.generate(ok: false, error: "proxy returned HTTP 500\n::warning::untrusted")
    output, status, rows = run_attest(response, 1)
    assert_equal 1, status
    assert_includes output, 'proxy returned HTTP 500\n::warning::untrusted'
    refute_match(/^::warning::untrusted$/, output)
    assert_empty rows
  end

  def test_non_json_failure_is_reported
    output, status, rows = run_attest("not json", 2)
    assert_equal 2, status
    assert_includes output, "tg mod attest returned no JSON error"
    assert_empty rows
  end

  def test_success_records_uploaded_attestation
    result = { uploaded: true, identity: "workflow", bundle: { verificationMaterial: { tlogEntries: [{ logIndex: "123" }] } } }
    output, status, rows = run_attest(JSON.generate(result), 0)
    assert_equal 0, status, output
    assert_includes rows, "| ftp | 0.2.0 | `#{SHA}` |"
  end
end
