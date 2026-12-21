using System.Text;

namespace Clinic.Api.Services;

/// <summary>Decorative ink for the simulator. Never a credential or proof of approval.</summary>
public static class SampleSignature
{
    // Each capital finishes at (60, 45), where the connected strokes begin.
    private static readonly string[] Capitals =
    [
        "M9 42 C8 22 41 5 35 19 L16 59 Q45 5 47 15 L34 50 Q66 1 62 19 C57 34 40 64 60 45",
        "M6 51 C21 58 52 4 52 13 C51 27 29 73 60 45 M9 44 Q35 32 70 33 M60 45",
        "M12 64 L42 15 M20 32 C-8 39 47 1 59 17 Q65 27 33 37 C94 20 17 84 25 51 Q29 41 60 45",
        "M6 30 Q13 23 20 25 C42 32 64 9 54 12 C41 16 19 76 27 60 Q31 52 60 45",
        "M10 48 C36 37 54 1 37 16 L12 62 M8 45 L62 31 M66 12 C57 23 21 76 60 45",
        "M7 32 C28 11 32 14 23 45 L20 60 C29 48 67 1 65 14 Q62 23 49 35 Q34 62 60 45",
        "M9 36 Q39 4 32 23 L13 59 L47 32 C74 10 32 67 60 45 M16 45 C-3 24 73 2 59 24 Q53 31 37 33 M60 45",
        "M6 55 C36 45 68 2 46 13 C31 21 15 51 23 55 Q30 58 60 45",
        "M13 23 C24 16 41 17 52 23 C89 45 7 71 13 50 Q19 37 42 13 L25 51 Q38 42 60 45",
        "M13 57 C40 50 45 3 31 17 L19 54 C20 26 58 1 55 21 Q52 32 31 37 Q41 57 60 45"
    ];

    private static readonly string[] Endings =
    [
        " C67 39 72 34 68 41 S62 58 77 42 Q90 26 80 48 Q98 26 90 46 Q89 53 104 42 L125 15 C137 1 113 32 100 51 Q123 26 115 43 Q113 52 132 41 M72 30 l3 -3",
        " Q83 20 65 48 Q90 25 83 43 C75 60 117 17 112 11 C106 7 92 42 90 49 Q111 26 105 43 Q103 52 132 41",
        " C85 15 102 55 67 51 Q53 44 88 31 Q78 56 97 40 Q116 21 105 45 C96 62 73 74 84 60 Q96 48 132 41",
        " Q79 26 73 40 C48 80 114 -6 104 13 Q98 24 81 49 Q102 27 98 42 Q94 52 115 38 Q110 50 132 41 M76 32 Q97 29 119 27",
        " C92 10 84 52 65 50 Q60 46 85 32 Q68 65 103 32 Q87 58 110 42 C137 20 144 6 131 16 C111 31 105 57 132 41",
        " Q87 23 71 47 Q102 22 87 46 Q107 26 103 41 C98 53 117 41 120 36 Q110 51 132 41 M111 28 l5 -4",
        " C91 13 87 47 67 50 Q58 48 83 33 Q72 60 102 35 C124 20 109 53 99 48 Q92 43 107 34 Q116 42 132 41 M71 26 Q79 18 86 23"
    ];

    // Distinct connected strokes for the staff in the demonstration catalogue.
    private static readonly IReadOnlyDictionary<long, (int Initial, int Ending, int Finish)> Samples =
        new Dictionary<long, (int, int, int)>
        {
            [2] = (5, 2, 0), [4] = (4, 3, 3), [5] = (0, 0, 2), [6] = (1, 1, 1),
            [7] = (2, 6, 4), [8] = (3, 5, 3), [10005] = (7, 3, 1), [20007] = (9, 2, 2),
            [30006] = (6, 1, 3), [40006] = (8, 5, 4), [50006] = (3, 0, 0), [50007] = (9, 4, 0),
            [50008] = (1, 5, 2), [50009] = (2, 2, 1), [50010] = (4, 0, 4), [50011] = (5, 4, 3),
            [50012] = (0, 3, 0), [50013] = (3, 4, 2), [50014] = (3, 6, 1), [50015] = (4, 1, 0)
        };

    private static readonly string[] Finishes =
    [
        " Q149 34 177 18 C149 44 6 57 26 62 Q78 50 185 49",
        " C188 13 146 58 19 58 Q123 40 181 53",
        " Q153 31 173 14 M16 66 Q102 42 180 45 M72 60 L148 52",
        " C157 29 201 24 151 40 C79 64 6 66 36 53 Q83 36 176 57",
        " Q159 28 182 27 M18 60 Q49 49 165 50 L100 57"
    ];

    public static string Svg(long userId)
    {
        if (userId <= 0) throw new ArgumentOutOfRangeException(nameof(userId));
        // Stable per account, even after a display name change. No user input enters the SVG.
        var seed = unchecked((ulong)userId * 2654435761UL);
        if (!Samples.TryGetValue(userId, out var style))
            style = ((int)(seed % (ulong)Capitals.Length),
                (int)((seed >> 8) % (ulong)Endings.Length),
                (int)((seed >> 16) % (ulong)Finishes.Length));
        var capital = Capitals[style.Initial];
        var ending = Endings[style.Ending];
        var finish = Finishes[style.Finish];
        int tilt = (int)((seed >> 20) % 7) - 5;
        int slant = (int)((seed >> 12) % 17) - 9;
        int weight = (int)((seed >> 4) % 6);
        return FormattableString.Invariant($"""
            <svg xmlns="http://www.w3.org/2000/svg" width="200" height="88" viewBox="0 0 200 88">
              <g transform="translate(6 5) rotate({tilt} 96 40) translate(0 42) skewX({slant}) translate(0 -42)" fill="none" stroke="#16459a" stroke-linejoin="round" stroke-linecap="round">
                <path d="{capital}{ending}" stroke-width="1.{weight + 4}"/>
                <path d="M132 41{finish}" stroke-width="1.{weight}"/>
              </g>
            </svg>
            """);
    }

    public static string DataUri(long userId) =>
        "data:image/svg+xml;base64," + Convert.ToBase64String(Encoding.UTF8.GetBytes(Svg(userId)));
}
