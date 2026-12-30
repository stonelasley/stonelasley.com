using System.Text.Json;
using StoneLasley.Application.Common;
using StoneLasley.Application.Common.Interfaces;

namespace StoneLasley.Application.Instagram;

/// <summary>A cached Instagram post as the site shows it: one image, linking to the post.</summary>
public sealed record FeedItem(string Id, string ImageUrl, string Permalink, string? Caption, string Timestamp);

/// <summary>
/// Keeps the long-lived token fresh and the media cached in D1's meta table. The API scales to zero and runs no
/// background jobs, so a GitHub Actions cron calls <see cref="RefreshAsync"/>.
/// </summary>
public sealed class InstagramFeed(MetaStore meta, IInstagram instagram, ISiteRevalidator site)
{
    private const string TokenKey = "instagram_token";
    private const string MediaKey = "instagram_media";

    public Task SetTokenAsync(string token, CancellationToken cancellationToken) => meta.PutAsync(TokenKey, token, cancellationToken);

    /// <summary>Renews the token, re-fetches media and revalidates the site. False when no token is stored yet.</summary>
    public async Task<bool> RefreshAsync(CancellationToken cancellationToken)
    {
        if (await meta.GetAsync(TokenKey, cancellationToken) is not { } token)
        {
            return false;
        }
        var renewed = await instagram.RefreshAsync(token, cancellationToken);
        await meta.PutAsync(TokenKey, renewed.AccessToken, cancellationToken);

        var items = (await instagram.MediaAsync(renewed.AccessToken, cancellationToken))
            .OrderByDescending(media => media.Timestamp, StringComparer.Ordinal)
            .Select(media => new FeedItem(
                media.Id, media.MediaType == "VIDEO" ? media.ThumbnailUrl ?? media.MediaUrl : media.MediaUrl, media.Permalink, media.Caption, media.Timestamp))
            .ToList();
        await meta.PutAsync(MediaKey, JsonSerializer.Serialize(items), cancellationToken);
        await site.RevalidateAsync(cancellationToken);
        return true;
    }

    public async Task<IReadOnlyList<FeedItem>> MediaAsync(CancellationToken cancellationToken) =>
        await meta.GetAsync(MediaKey, cancellationToken) is { } json ? JsonSerializer.Deserialize<List<FeedItem>>(json)! : [];
}
