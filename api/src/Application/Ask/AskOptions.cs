namespace StoneLasley.Application.Ask;

/// <summary>How "Ask" retrieves and answers. Retrieval shares Search:Vector (index, TopK and the cosine floor).</summary>
public sealed class AskOptions
{
    public const string SectionName = "Ask";

    /// <summary>Longer questions are refused before anything is embedded or generated.</summary>
    public int MaxQuestionLength { get; set; } = 300;

    /// <summary>Passages (chunks) given to the model, best first.</summary>
    public int Passages { get; set; } = 8;

    /// <summary>Use the in-process fake model (E2E, local dev without an Azure key).</summary>
    public bool Fake { get; set; }
}
