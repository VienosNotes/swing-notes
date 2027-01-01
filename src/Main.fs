namespace App

open App.Types
open App.components
open App.components.ScoreParts
open Elmish.Sub
open Feliz
open Fable.Core
open Fable.Core.JsInterop

module Main =

    
    let beatsPerMeasure = Beats 4

    let private barEnd (beat: Beats) = Bars (beat.v / beatsPerMeasure.v + 1)

    let private trim (length: Bars) model =
        let limit = Beats (length.v * beatsPerMeasure.v)
        let clip i lyric =
            match lyric.mode with
            | FixedLength n when i + n > limit -> { lyric with mode = FixedLength (limit - i) }
            | _ -> lyric
        { model with
            songLength = length
            chords = model.chords |> Map.filter (fun i _ -> i < limit)
            lyrics = model.lyrics |> Map.filter (fun i _ -> i < limit) |> Map.map clip
            sections = model.sections |> Map.filter (fun i _ -> i < length) }

    let private commitBeat (view: ChordView) cursor text model =
        let i = cursor.beatIndex
        let updated =
            match cursor.lane, text with
            | Chord, "" -> { model with chords = Map.remove i model.chords }
            | Lyric, "" -> { model with lyrics = Map.remove i model.lyrics }
            | Chord, _ ->
                match Map.tryFind i model.chords with
                | Some chord when view.Display chord = text -> model
                | _ ->
                    let chord = { text = view.original text; automatic = false }
                    { model with chords = Map.add i chord model.chords }
            | Lyric, _ ->
                let lyric =
                    match Map.tryFind i model.lyrics with
                    | Some existing -> { existing with text = text }
                    | None -> { text = text; mode = Auto }
                { model with lyrics = Map.add i lyric model.lyrics }
        let length = if text = "" then model.songLength else max model.songLength (barEnd i)
        { updated with editing = Idle; songLength = length }

    let updateWith (view: ChordView) msg model =
        match model.editing, msg with
        | Idle, EditSection bar ->
            let section =
                model.sections
                |> Map.tryFind bar
                |> Option.defaultWith (fun () ->
                    { id = System.Guid.NewGuid(); name = ""; padding = Bars 0 })
            { model with editing = EditingSection (bar, section) }
        | EditingSection (bar, s), SetSectionName name ->
            { model with editing = EditingSection (bar, { s with name = name }) }
        | EditingSection (bar, s), SetPadding padding ->
            { model with editing = EditingSection (bar, { s with padding = padding }) }
        | EditingSection (bar, s), SaveSection when not (System.String.IsNullOrWhiteSpace s.name) ->
            { model with sections = Map.add bar { s with name = s.name.Trim() } model.sections
                         songLength = max model.songLength (Bars (bar.v + 1))
                         editing = Idle }
        | EditingSection (bar, _), RemoveSectionLabel target when bar = target ->
            { model with sections = Map.remove bar model.sections; editing = Idle }
        | EditingSection _, CancelSection -> { model with editing = Idle }
        | Idle, ClickBeat (beatIndex, lane) ->
            let draft =
                match lane with
                | Chord -> Map.tryFind beatIndex model.chords |> Option.map view.Display
                | Lyric -> Map.tryFind beatIndex model.lyrics |> Option.map _.text
            { model with editing = EditingBeat ({ beatIndex = beatIndex; lane = lane }, Option.defaultValue "" draft) }
        | EditingBeat (cursor, _), InputText text ->
            { model with editing = EditingBeat (cursor, text) }
        | EditingBeat (cursor, text), Commit -> commitBeat view cursor text model
        | EditingBeat _, Cancel -> { model with editing = Idle }
        | Idle, SetSongLength length when length >= model.songLength ->
            { model with songLength = length }
        | Idle, ConfirmTrim length when length >= Bars 0 && length < model.songLength ->
            trim length model
        | _ -> model

    let update = updateWith originalView

    let initModel = {
        editing = Idle
        songLength = Bars 0
        lyrics = Map.empty
        chords = Map.empty
        sections = Map.empty
    }

    type Library = {
        view: ChordView
        performing: bool
        ready: bool
        busy: bool
        model: Model
        dispatch: Msg -> unit
        render: unit -> ReactElement
    }

    [<Import("useSongs", "./Songs.jsx")>]
    let private useSongs (options: obj) : Library = jsNative

    [<ReactComponent>]
    let El() =
        importSideEffects "./App.css"
        let library = useSongs {|
            initial = initModel
            encode = Snapshot.encode
            decode = Snapshot.decode initModel
            extend = fun n -> SetSongLength (Bars n)
            trim = fun n -> ConfirmTrim (Bars n)
            reduce = fun (action: {| model: Model; msg: Msg; view: ChordView |}) ->
                updateWith action.view action.msg action.model
        |}
        let model, dispatch = library.model, library.dispatch
            
        let defaultCtx = {
            chordView = library.view
            beatsPerMeasure = beatsPerMeasure
            barsPerRow = Bars 4
            editableBars = if library.performing then model.songLength else model.editableBars
            dispatch = dispatch
        }
        
        Html.div [
            prop.className (if library.performing then "workspace performing" else "workspace")
            prop.children [
                library.render()
                Html.main [
                    prop.className "sheet"
                    if library.busy then prop.custom ("inert", "")
                    if library.ready then
                        prop.children [
                            if library.performing then performanceView defaultCtx model
                            else sectionView defaultCtx model
                        ]
                ]
            ]
        ]
