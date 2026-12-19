using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace StoneLasley.Api.FunctionalTests.SearchEval;

/// <summary>
/// "Ask" answers on the seeded corpus (#30): every graded query goes through /ask with the real model, and the report
/// says how often answers cite a judged Post and how often 'none' queries are refused. Report only: answers vary from
/// run to run, and five 'none' queries make one flip worth 0.2, so nothing here fails on quality. It runs after the
/// search gate, within a time budget, so a busy model can never stop that gate from running or the job from finishing.
/// </summary>
public partial class SearchEvalTests
{
    // About five of the model's minutes for 45 questions, with room for preview and production taking some.
    private static readonly TimeSpan AnswerBudget = TimeSpan.FromMinutes(15);

    [Test]
    [Order(2)]
    public async Task Answer_quality_is_reported()
    {
        if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("AzureOpenAI__ApiKey")))
        {
            AnswerReport.Status("infra", "AzureOpenAI__ApiKey is not set, so there is no model to answer with");
            Assert.Inconclusive("The answer eval needs AzureOpenAI__Endpoint and AzureOpenAI__ApiKey.");
        }

        // A second host on the same Worker: it reads the Posts and vectors the fixture seeded, but answers for real.
        await using var api = new ApiFactory().WithRealVectors().WithRealAnswers();
        using var client = api.CreateClient();
        var answers = new List<(AnswerOutcome Outcome, string? Text)>();
        using var budget = new CancellationTokenSource(AnswerBudget);
        try
        {
            foreach (var (query, i) in Corpus.Queries().Select((query, i) => (query, i)))
            {
                var response = await AskAsync(client, query.Q, visitor: i, budget.Token);
                answers.Add((new AnswerOutcome(query, response.Answered ? [.. response.Sources.Select(s => s.Slug)] : null), response.Answer));
            }
        }
        // An HTTP failure, a request timeout, or the budget running out: no report, but nothing failed either.
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException)
        {
            AnswerReport.Status("infra", $"/ask stopped after {answers.Count} questions: {e.Message}");
            Assert.Inconclusive($"INFRA: /ask stopped: {e.Message}");
        }

        AnswerReport.Write(AnswerMetrics.Score([.. answers.Select(a => a.Outcome)]), answers);
    }

    // The deployment's 10,000 tokens a minute cover about nine questions, and preview and production share them, so
    // the eval waits out the window whenever /ask says the model is busy.
    private const int BusyRetries = 3;

    private static async Task<AskResponse> AskAsync(HttpClient client, string question, int visitor, CancellationToken cancellationToken)
    {
        for (var attempt = 0; ; attempt++)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "/ask") { Content = JsonContent.Create(new { question }) };
            request.Headers.Add("X-Visitor-Ip", $"answer-eval-{visitor}");
            using var response = await client.SendAsync(request, cancellationToken);
            if (response.StatusCode == HttpStatusCode.TooManyRequests && attempt < BusyRetries)
            {
                await Task.Delay(TimeSpan.FromSeconds(61), cancellationToken);
                continue;
            }
            response.EnsureSuccessStatusCode();
            return (await response.Content.ReadFromJsonAsync<AskResponse>(cancellationToken))!;
        }
    }

    /// <summary>The answer eval's report: scores, then every question with what it cited, for reading the answers.</summary>
    private static class AnswerReport
    {
        public static void Status(string status, string detail) =>
            File.WriteAllText(Path.Combine(Report.Directory, "answer-eval-status"), $"{status}\n{detail}\n");

        public static void Write(AnswerScores scores, IReadOnlyList<(AnswerOutcome Outcome, string? Text)> answers)
        {
            var graded = answers.Where(a => a.Outcome.Query.Type != "none").ToList();
            var none = answers.Count - graded.Count;
            var md = new StringBuilder();
            md.AppendLine("## Answer eval (report only)");
            md.AppendLine();
            md.AppendLine("| Type | answered | grounded | precision | queries |");
            md.AppendLine("|---|---|---|---|---|");
            foreach (var (type, s) in scores.ByType.Prepend(new("overall", scores.Overall)))
            {
                var count = type == "overall" ? graded.Count : graded.Count(a => a.Outcome.Query.Type == type);
                md.AppendLine(CultureInfo.InvariantCulture, $"| {type} | {s.Answered:F3} | {s.Grounded:F3} | {s.Precision:F3} | {count} |");
            }
            md.AppendLine();
            md.AppendLine(CultureInfo.InvariantCulture, $"No-answer queries refused: {Math.Round(scores.Refused * none)} of {none}.");
            md.AppendLine();
            md.AppendLine("<details><summary>Every question</summary>");
            md.AppendLine();
            md.AppendLine("| Type | Question | Cited | Answer |");
            md.AppendLine("|---|---|---|---|");
            foreach (var (outcome, text) in answers)
            {
                md.AppendLine(CultureInfo.InvariantCulture, $"| {outcome.Query.Type} | {Cell(outcome.Query.Q)} | {Verdict(outcome)} | {Cell(text ?? "")} |");
            }
            md.AppendLine();
            md.AppendLine("</details>");

            TestContext.Out.WriteLine(md.ToString());
            File.WriteAllText(Path.Combine(Report.Directory, "answer-eval-report.md"), md.ToString());
            File.WriteAllText(Path.Combine(Report.Directory, "answer-eval-scores.json"), JsonSerializer.Serialize(scores, Json));
            Status("pass", "");
        }

        // ✅ is what the eval wants: a judged Post cited, or a 'none' query refused.
        private static string Verdict(AnswerOutcome outcome) => (outcome.Query.Judged, outcome.Cited) switch
        {
            (null, null) => "✅ refused",
            (null, var cited) => $"❌ {string.Join(", ", cited)}",
            (_, null) => "❌ refused",
            (var judged, var cited) => $"{(cited.Any(judged.ContainsKey) ? "✅" : "❌")} {string.Join(", ", cited)}",
        };

        private static string Cell(string text) => text.ReplaceLineEndings(" ").Replace("|", "\\|", StringComparison.Ordinal);
    }
}
