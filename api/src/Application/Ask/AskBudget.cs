using Microsoft.Extensions.Options;

namespace StoneLasley.Application.Ask;

/// <summary>
/// Counts model calls per UTC day, the day Workers AI's free allocation resets on, and refuses past Ask:DailyLimit.
/// It's in memory: the API runs at most one replica, and a restart starts the count over, so it caps a burst of
/// abuse rather than keeping exact books.
/// </summary>
public sealed class AskBudget(TimeProvider time, IOptions<AskOptions> options)
{
    private readonly Lock _lock = new();
    private DateOnly _day;
    private int _spent;

    /// <summary>Takes one call from today's budget, or returns false when it's spent.</summary>
    public bool TrySpend()
    {
        var today = DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime);
        lock (_lock)
        {
            if (today != _day)
            {
                (_day, _spent) = (today, 0);
            }
            if (_spent >= options.Value.DailyLimit)
            {
                return false;
            }
            _spent++;
            return true;
        }
    }
}
