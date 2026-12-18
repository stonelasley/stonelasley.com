namespace StoneLasley.Application.Common.Interfaces;

/// <summary>One turn of a conversation with the model: <c>system</c>, <c>user</c> or <c>assistant</c>.</summary>
public sealed record ChatMessage(string Role, string Content);

/// <summary>Writes the model's reply to a conversation (Workers AI, through the Worker's <c>/ai/generate</c>).</summary>
public interface ITextGenerator
{
    /// <summary>The reply, at most <paramref name="maxTokens"/> tokens long.</summary>
    Task<string> GenerateAsync(IReadOnlyList<ChatMessage> messages, int maxTokens, CancellationToken cancellationToken);
}
