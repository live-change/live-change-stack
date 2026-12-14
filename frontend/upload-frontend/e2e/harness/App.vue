<template>
  <div>
    <div class="modes">
      <button type="button" data-testid="mode-single" @click="mode = 'single'">Single</button>
      <button type="button" data-testid="mode-pair" @click="mode = 'pair'">Pair</button>
      <button type="button" data-testid="mode-typed" @click="mode = 'typed'">Typed</button>
      <button type="button" data-testid="mode-none" @click="mode = 'none'">None</button>
    </div>

    <div v-if="mode === 'single'" class="single" data-testid="only-col">
      <FileInput class="fill" drop-label="Only" @input="file => only = fileName(file)">
        <span class="fill-label">Only file</span>
      </FileInput>
      <p data-testid="only-result">{{ only }}</p>
    </div>

    <div v-if="mode === 'pair'" class="row">
      <div class="col" data-testid="left-col">
        <FileInput class="fill" drop-label="Left" @input="file => left = fileName(file)">
          <span class="fill-label">Left photo</span>
        </FileInput>
        <p data-testid="left-result">{{ left }}</p>
      </div>
      <div class="col" data-testid="right-col">
        <FileInput class="fill" drop-label="Right" @input="file => right = fileName(file)">
          <span class="fill-label">Right ged</span>
        </FileInput>
        <p data-testid="right-result">{{ right }}</p>
      </div>
    </div>

    <div v-if="mode === 'typed'" class="row">
      <div class="col" data-testid="photo-col">
        <FileInput class="fill" drop-label="Photo" accept="image/*" @input="file => photo = fileName(file)">
          <span class="fill-label">Photo</span>
        </FileInput>
        <p data-testid="photo-result">{{ photo }}</p>
      </div>
      <div class="col" data-testid="ged-col">
        <FileInput class="fill" drop-label="GED" accept=".ged" @input="file => ged = fileName(file)">
          <span class="fill-label">GED</span>
        </FileInput>
        <p data-testid="ged-result">{{ ged }}</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'

import FileInput from '../../front/src/FileInput.vue'

const mode = ref('pair')
const left = ref('')
const right = ref('')
const only = ref('')
const photo = ref('')
const ged = ref('')

function fileName(file) {
  if(!file) return ''
  if(file.name) return file.name
  if(file.length && file[0] && file[0].name) return file[0].name
  return ''
}
</script>

<style>
body {
  margin: 0;
  font-family: sans-serif;
}

.modes {
  display: flex;
  gap: 8px;
  padding: 12px;
}

.row {
  display: flex;
  gap: 200px;
  padding: 48px;
}

.col,
.single {
  width: 220px;
}

.single {
  margin: 48px;
}

.fill {
  display: flex;
  width: 220px;
  min-height: 160px;
}

.fill-label {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  border: 1px solid #ccc;
}
</style>
