namespace App

open App.Types
open App.components
open App.components.ScoreParts
open Elmish.Sub
open Feliz
open Fable.Core
open Fable.Core.JsInterop

module Main =

    
    let update msg model =
        match msg with
        | EditSection bar ->
            let section =
                model.sections
                |> Map.tryFind bar
                |> Option.defaultWith (fun () ->
                    { id = System.Guid.NewGuid(); name = ""; padding = Bars 0 })
            { model with sectionDraft = Some (bar, section) }
        | SetSectionName name ->
            { model with sectionDraft = model.sectionDraft |> Option.map (fun (bar, s) -> bar, { s with name = name }) }
        | SetPadding padding ->
            { model with sectionDraft = model.sectionDraft |> Option.map (fun (bar, s) -> bar, { s with padding = padding }) }
        | SaveSection ->
            match model.sectionDraft with
            | Some (bar, s) when not (System.String.IsNullOrWhiteSpace s.name) ->
                { model with sections = Map.add bar { s with name = s.name.Trim() } model.sections
                             sectionDraft = None }
            | _ -> model
        | RemoveSectionLabel bar ->
            { model with sections = Map.remove bar model.sections; sectionDraft = None }
        | CancelSection -> { model with sectionDraft = None }
        | ClickBeat(beatIndex, lane) -> {
            model with cursor = Some { beatIndex = beatIndex; lane = lane }
                       draft = match lane with
                               | Chord -> (Map.tryFind beatIndex model.chords) |> Option.map _.text
                               | Lyric -> (Map.tryFind beatIndex model.lyrics) |> Option.map _.text
            }
        | InputText text ->
            match model.cursor with
            | Some _ -> { model with draft = Some text }
            | _ -> model
        | Commit ->
            match (model.cursor, model.draft) with
            | Some { lane = Chord; beatIndex = i }, Some draft -> { model with chords = Map.add i { text = draft } model.chords; cursor = None; draft = None }
            | Some { lane = Chord; beatIndex = i}, None -> { model with chords = Map.remove i model.chords; cursor = None; draft = None }
            | Some { lane = Lyric; beatIndex = i }, Some draft -> { model with lyrics = Map.add i { text = draft; mode = Auto } model.lyrics; cursor = None; draft = None }
            | Some { lane = Lyric; beatIndex = i}, None -> { model with lyrics = Map.remove i model.lyrics; cursor = None; draft = None }
            | _ -> { model with cursor = None; draft = None }
        | Cancel -> { model with cursor = None; draft = None }

    let initModel = {
            sectionDraft = None
            cursor = None
            draft = None
            lyrics = Map.empty
            chords = Map.empty
            sections = Map.empty
        }

    [<ReactComponent>]
    let El() =
        importSideEffects "./App.css"
        let model, dispatch =
            React.useReducer(
                (fun (model: Model) (msg: Msg) -> update msg model),
                initModel
            )
            
        let defaultCtx = {
            beatsPerMeasure = Beats 4
            barsPerRow = Bars 4
            totalBars = Bars 80
            dispatch = dispatch
        }
        
        Html.div [            
            sectionView defaultCtx model
        ]
