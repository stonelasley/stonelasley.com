using System.Net;
using System.Text;

namespace StoneLasley.Api.FunctionalTests;

/// <summary>
/// The Worker's generation route (#30) checks its input before it calls Workers AI, so none of these reach the model
/// and they run without Cloudflare access.
/// </summary>
public class WorkerGenerateTests
{
    [TestCase("not json")]
    [TestCase("""{"maxTokens":10}""")]
    [TestCase("""{"messages":[],"maxTokens":10}""")]
    [TestCase("""{"messages":[{"role":"user"}],"maxTokens":10}""")]
    [TestCase("""{"messages":[{"role":"user","content":"hi"}]}""")]
    [TestCase("""{"messages":[{"role":"user","content":"hi"}],"maxTokens":0}""")]
    [TestCase("""{"messages":[{"role":"user","content":"hi"}],"maxTokens":1.5}""")]
    [TestCase("""{"messages":[{"role":"user","content":"hi"}],"maxTokens":1025}""")]
    public async Task Rejects_a_malformed_request(string body)
    {
        using var worker = Testing.WorkerClient();

        using var response = await worker.PostAsync("/ai/generate", new StringContent(body, Encoding.UTF8, "application/json"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }
}
