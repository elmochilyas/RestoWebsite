export class MenuValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MenuValidationError'
  }
}

export class MenuNotFoundError extends Error {
  constructor(message = 'Ressource introuvable.') {
    super(message)
    this.name = 'MenuNotFoundError'
  }
}
