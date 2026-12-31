import { useState } from 'react'
import { settingsSlice } from '../app/settings'
import { useAppDispatch, useAppSelector } from '../app/store'
import { loadPhoto } from '../views/photo'
import { setPicture } from '../views/picture'

const { actions } = settingsSlice

/** Which picture gets scrambled: the built-in sunset or a photo from the device. */
export function PhotoPicker() {
  const dispatch = useAppDispatch()
  const own = useAppSelector((state) => state.settings.photo > 0)
  const [failed, setFailed] = useState(false)

  async function load(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0]
    // So that choosing the same file again counts as a change.
    input.value = ''
    if (!file) return
    try {
      await loadPhoto(file)
      setFailed(false)
      dispatch(actions.photoChanged(true))
    } catch {
      setFailed(true)
    }
  }

  return (
    <div className="photo">
      <label className="button photo__pick">
        Use your own photo
        <input type="file" accept="image/*" className="visually-hidden" onChange={(event) => void load(event.target)} />
      </label>
      {own && (
        <button
          type="button"
          className="button"
          onClick={() => {
            setPicture(null)
            dispatch(actions.photoChanged(false))
          }}
        >
          Sunset
        </button>
      )}
      <p className="photo__note" role={failed ? 'alert' : undefined}>
        {failed ? 'This file could not be read as a picture.' : 'It stays on your device.'}
      </p>
    </div>
  )
}
