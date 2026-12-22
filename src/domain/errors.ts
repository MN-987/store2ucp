export class DomainError extends Error {
	constructor(
		readonly code: string,
		message: string,
	) {
		super(message);
		this.name = new.target.name;
	}
}

export class ValidationError extends DomainError {
	constructor(message: string) {
		super("invalid_request", message);
	}
}

export class RequestTooLargeError extends DomainError {
	constructor(message: string) {
		super("request_too_large", message);
	}
}

export class NotFoundError extends DomainError {
	constructor(message: string) {
		super("not_found", message);
	}
}
