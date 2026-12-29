module ComponentsTests

open Fable.Jester
open App.Types
open App.Main
open App.components.ScoreParts

let ctx = { chordView = originalView; beatsPerMeasure = Beats 4; barsPerRow = Bars 4; editableBars = Bars 80; dispatch = ignore }

let addSection bar padding model =
    model
    |> update (EditSection (Bars bar))
    |> update (SetSectionName " A ")
    |> update (SetPadding (Bars padding))
    |> update SaveSection

Jest.test("editing lyrics preserves their fixed length", fun () ->
    let original = { text = "old"; mode = FixedLength (Beats 3) }
    let model =
        { initModel with lyrics = Map.ofList [Beats 0, original] }
        |> update (ClickBeat (Beats 0, Lyric))
        |> update (InputText "new")
        |> update Commit
    Jest.expect((model.lyrics.[Beats 0] = { original with text = "new" })).toBe(true)
)

Jest.test("empty commits delete events but keep an explicit song end", fun () ->
    let edit lane text model =
        model |> update (ClickBeat (Beats 8, lane)) |> update (InputText text) |> update Commit
    let score = initModel |> edit Chord "Am" |> edit Lyric "a"
    Jest.expect(score.songLength.v).toBe(3)
    Jest.expect((score |> update (SetSongLength (Bars 2))).songLength.v).toBe(3)
    let cleared = score |> update (SetSongLength (Bars 6)) |> edit Lyric "" |> edit Chord ""
    Jest.expect(cleared.chords.IsEmpty && cleared.lyrics.IsEmpty).toBe(true)
    Jest.expect(cleared.songLength.v).toBe(6)
    Jest.expect((cleared |> update (SetSongLength (Bars 1))).songLength.v).toBe(6)
    Jest.expect((cleared |> update (ConfirmTrim (Bars 1))).songLength.v).toBe(1)
)

Jest.test("trim only on confirmation and retain a clipped final lyric", fun () ->
    let original =
        { initModel with
            lyrics = Map.ofList [ Beats 3, { text = "a"; mode = FixedLength (Beats 2) }
                                  Beats 4, { text = "b"; mode = Auto } ]
            chords = Map.ofList [ Beats 3, { text = "C"; automatic = false }; Beats 4, { text = "F"; automatic = false } ] }
        |> addSection 0 2 |> addSection 1 0 |> update (SetSongLength (Bars 200))
    let restored = original |> App.Snapshot.encode |> App.Snapshot.decode initModel
    Jest.expect(restored.editableBars.v).toBe(200)
    let trimmed = restored |> update (ConfirmTrim (Bars 1))
    Jest.expect(trimmed.sections.Count).toBe(1)
    Jest.expect(trimmed.sections.[Bars 0].padding.v).toBe(2)
    Jest.expect(trimmed.lyrics.Count).toBe(1)
    Jest.expect((trimmed.lyrics.[Beats 3].mode = FixedLength (Beats 1))).toBe(true)
    Jest.expect(trimmed.chords.Count).toBe(1)
    Jest.expect(trimmed.chords.[Beats 3].text).toBe("C")
    let empty = trimmed |> update (ConfirmTrim (Bars 0))
    Jest.expect(empty.chords.IsEmpty && empty.lyrics.IsEmpty && empty.sections.IsEmpty).toBe(true)
)

Jest.test("other edits cannot replace an open section draft", fun () ->
    let model =
        initModel |> update (EditSection (Bars 4)) |> update (SetSectionName "Intro")
        |> update (ClickBeat (Beats 2, Chord)) |> update (EditSection (Bars 1)) |> update SaveSection
    Jest.expect(model.sections.[Bars 4].name).toBe("Intro")
    Jest.expect(model.songLength.v).toBe(5)
    Jest.expect(model.editableBars.v).toBe(80)
)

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
        let merged = model |> update (EditSection (Bars 2)) |> update (RemoveSectionLabel (Bars 2))
        Jest.expect((layoutRows ctx merged.sections).Length).toBe(20)
        Jest.expect(merged.chords.[Beats 10].text).toBe("C")
        Jest.expect(merged.lyrics.[Beats 10].text).toBe("test")
    )
)
