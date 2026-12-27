module ComponentsTests

open Fable.Jester
open App.Types
open App.Main
open App.components.ScoreParts

let ctx = { beatsPerMeasure = Beats 4; barsPerRow = Bars 4; totalBars = Bars 80; dispatch = ignore }

let addSection bar padding model =
    model
    |> update (EditSection (Bars bar))
    |> update (SetSectionName " A ")
    |> update (SetPadding (Bars padding))
    |> update SaveSection

Jest.describe("Score sections", fun () ->
    Jest.test("breaks before a section and pads only its first line", fun () ->
        let model = initModel |> addSection 2 1
        let rows = layoutRows ctx model.sections
        Jest.expect(rows.[0].count).toBe(2)
        Jest.expect(rows.[1].first.v).toBe(2)
        Jest.expect(rows.[1].padding).toBe(1)
        Jest.expect(rows.[1].count).toBe(3)
        Jest.expect(rows.[2].first.v).toBe(5)
        Jest.expect(rows.[2].padding).toBe(0)
    )

    Jest.test("keeps every bar once with adjacent and edge sections", fun () ->
        let model = initModel |> addSection 0 3 |> addSection 1 0 |> addSection 79 2
        let rows = layoutRows ctx model.sections
        let bars = [ for row in rows do yield! [row.first.v .. row.first.v + row.count - 1] ]
        Jest.expect((bars = [0..79])).toBe(true)
        Jest.expect((List.last rows).padding).toBe(2)
    )

    Jest.test("cancels edits and merges rows without moving notes", fun () ->
        let original =
            initModel
            |> update (ClickBeat (Beats 10, Chord)) |> update (InputText "C") |> update Commit
            |> update (ClickBeat (Beats 10, Lyric)) |> update (InputText "test") |> update Commit
        let model =
            original |> addSection 2 3 |> update (EditSection (Bars 2))
            |> update (SetSectionName "B") |> update CancelSection
        Jest.expect(model.sections.[Bars 2].name).toBe("A")
        let merged = model |> update (RemoveSectionLabel (Bars 2))
        Jest.expect((layoutRows ctx merged.sections).Length).toBe(20)
        Jest.expect(merged.chords.[Beats 10].text).toBe("C")
        Jest.expect(merged.lyrics.[Beats 10].text).toBe("test")
    )
)
